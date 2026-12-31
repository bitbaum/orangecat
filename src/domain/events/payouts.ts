/**
 * Money out of an event: paying the crew and refunding tickets.
 *
 * OrangeCat holds no money. The organizer pays from their own connected
 * wallet through the same rail as the Send screen (sendToRecipient — which
 * also writes OrangeCat's audit record of the send). This module adds the two
 * things an event needs on top: the rules (only the organizer; only someone
 * on the crew; never twice) and the event's own record of who was paid what,
 * which the organizer and the person paid can both read.
 *
 * Never twice is kept by the database, not by looking first: each payment
 * claims its key before the wallet is asked (payoutEffects.ts), and a send
 * that got no answer stays 'unconfirmed' until the organizer says what their
 * wallet shows (settleUnconfirmedPayout). It is never sent again by itself.
 *
 * "Paid another way" is recorded too (method 'other'): Twint and cash are how
 * a lot of crews are paid, and a record that pretends otherwise is wrong.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { EVENT_PAYOUT_NOTE_MAX, type EventPayoutMethod } from '@/config/event-payouts';
import {
  sendToRecipient,
  type SendResult,
  type SendSuccess,
} from '@/domain/payments/sendPaymentService';
import { convertToBtcOrNull } from '@/services/currency/rates.server';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { ROUTES } from '@/config/routes';
import type { EventRole } from './crew';
import {
  PayoutError,
  UNCONFIRMED_SENTENCE,
  claimPayout,
  closeClaim,
  crewEffect,
  refundEffect,
  refusalFor,
  type EventPayout,
} from './payoutEffects';
import { cancelRefundedTicket, refundsOf, ticketPayments, type TicketRow } from './refundedTickets';

export { PayoutError, type EventPayout } from './payoutEffects';

export interface PayoutCtx {
  /** The organizer's own client (RLS as them). */
  supabase: AnySupabaseClient;
  /** System client, for the writes made after the organizer was checked. */
  admin: AnySupabaseClient;
  organizerId: string;
}

export async function organizerEvent(ctx: PayoutCtx, eventId: string) {
  const { data: event } = await ctx.supabase
    .from(ENTITY_REGISTRY.event.tableName)
    .select('id, title, user_id, currency')
    .eq('id', eventId)
    .maybeSingle();
  if (!event) {
    throw new PayoutError('Event not found', 'not_found');
  }
  if (event.user_id !== ctx.organizerId) {
    throw new PayoutError('Only the organizer can pay from this event', 'forbidden');
  }
  return event as { id: string; title: string; currency: string | null };
}

async function usernameOf(admin: AnySupabaseClient, userId: string): Promise<string> {
  const { data } = await admin
    .from(DATABASE_TABLES.PROFILES)
    .select('username')
    .eq('id', userId)
    .maybeSingle();
  if (!data?.username) {
    throw new PayoutError('That person has no OrangeCat username to pay', 'not_found');
  }
  return data.username as string;
}

/**
 * Send for a claim that is already held, and close the claim with the answer
 * when it is not a yes: a plain no frees the key, no answer keeps it.
 */
async function sendClaimed(
  ctx: PayoutCtx,
  claim: EventPayout,
  username: string,
  amountBtc: number,
  memo: string
): Promise<SendSuccess> {
  let sent: SendResult;
  try {
    sent = await sendToRecipient(ctx.organizerId, username, amountBtc, memo);
  } catch {
    // No answer either way: the wallet may have paid.
    sent = { ok: false, reason: 'payment_unconfirmed', message: '' };
  }
  if (sent.ok) {
    return sent;
  }
  if (sent.reason === 'payment_unconfirmed') {
    await closeClaim(ctx.admin, claim.id, { status: 'unconfirmed' });
    throw new PayoutError(UNCONFIRMED_SENTENCE, 'unconfirmed', claim.id);
  }
  await closeClaim(ctx.admin, claim.id, {
    status: 'failed',
    note: sent.message.slice(0, EVENT_PAYOUT_NOTE_MAX),
  });
  throw new PayoutError(sent.message, 'send_failed');
}

const cleanNote = (note: unknown) =>
  typeof note === 'string' && note.trim() ? note.trim().slice(0, EVENT_PAYOUT_NOTE_MAX) : null;

/**
 * Pay one person on the crew their role's fee.
 * 'lightning': sent now from the organizer's wallet. 'other': the organizer
 * paid outside OrangeCat and is recording it.
 */
export async function payCrewMember(
  ctx: PayoutCtx,
  params: { roleId: string; recipientUserId: string; method: EventPayoutMethod; note?: unknown }
): Promise<EventPayout> {
  const { data: roleRow } = await ctx.supabase
    .from(DATABASE_TABLES.EVENT_ROLES)
    .select('id, event_id, role_title, fee_amount, assignee_user_ids')
    .eq('id', params.roleId)
    .maybeSingle();
  if (!roleRow) {
    throw new PayoutError('Role not found', 'not_found');
  }
  const role = roleRow as Pick<
    EventRole,
    'id' | 'event_id' | 'role_title' | 'fee_amount' | 'assignee_user_ids'
  >;
  const event = await organizerEvent(ctx, role.event_id);
  if (!role.assignee_user_ids.includes(params.recipientUserId)) {
    throw new PayoutError(`They are not on the crew as ${role.role_title}`, 'invalid');
  }

  const { data: earlier } = await ctx.admin
    .from(DATABASE_TABLES.EVENT_PAYOUTS)
    .select('id')
    .eq('kind', 'crew')
    .eq('role_id', role.id)
    .eq('recipient_user_id', params.recipientUserId)
    .eq('status', 'sent')
    .maybeSingle();
  if (earlier) {
    throw new PayoutError('Already paid for this role', 'already');
  }

  const fee = Number(role.fee_amount ?? NaN);
  const currency = event.currency || 'CHF';
  const hasFee = Number.isFinite(fee) && fee > 0;
  const base = {
    event_id: event.id,
    kind: 'crew' as const,
    role_id: role.id,
    attendee_id: null,
    recipient_user_id: params.recipientUserId,
    amount: hasFee ? fee : null,
    currency: hasFee ? currency : null,
    note: cleanNote(params.note),
  };

  const effect = crewEffect(role.id, params.recipientUserId);

  if (params.method === 'other') {
    const row = await claimPayout(
      ctx.admin,
      ctx.organizerId,
      effect,
      { ...base, amount_btc: null, method: 'other' },
      'sent'
    );
    await notifyPaid(params.recipientUserId, event, 'crew', 'recorded');
    return row;
  }

  if (!hasFee) {
    throw new PayoutError(`Set a fee for ${role.role_title} first`, 'invalid');
  }
  const amountBtc = await convertToBtcOrNull(fee, currency);
  if (amountBtc === null) {
    throw new PayoutError(
      `No Bitcoin rate for ${currency} right now — try again shortly`,
      'invalid'
    );
  }
  const username = await usernameOf(ctx.admin, params.recipientUserId);
  const claim = await claimPayout(
    ctx.admin,
    ctx.organizerId,
    effect,
    { ...base, amount_btc: amountBtc, method: 'lightning' },
    'pending'
  );
  const sent = await sendClaimed(
    ctx,
    claim,
    username,
    amountBtc,
    `${role.role_title} — ${event.title}`
  );
  const row = await closeClaim(ctx.admin, claim.id, {
    status: 'sent',
    payment_hash: sent.paymentHash,
  });
  await notifyPaid(params.recipientUserId, event, 'crew', 'sent');
  return row;
}

/**
 * Refund a paid ticket: what the buyer paid for it goes back from the
 * organizer's wallet ('lightning') or was given back another way ('other');
 * either way the ticket is cancelled and its seat freed.
 */
export async function refundTicket(
  ctx: PayoutCtx,
  params: { eventId: string; attendeeId: string; method: EventPayoutMethod; note?: unknown }
): Promise<EventPayout> {
  const event = await organizerEvent(ctx, params.eventId);
  const { data: ticket } = await ctx.supabase
    .from(DATABASE_TABLES.EVENT_ATTENDEES)
    .select('id, user_id, payment_status, transaction_id')
    .eq('id', params.attendeeId)
    .eq('event_id', event.id)
    .maybeSingle();
  if (!ticket || ticket.payment_status !== 'paid') {
    throw new PayoutError('No paid ticket to refund', 'not_found');
  }
  // A guest bought without an account: no wallet on record to send to, and no
  // one to notify. The refund is recorded as given back another way.
  const buyerId = (ticket.user_id as string | null) ?? null;
  if (!buyerId && params.method === 'lightning') {
    throw new PayoutError(
      'A guest has no wallet on record — give the money back another way and record it here',
      'invalid'
    );
  }

  const ticketRow = ticket as TicketRow;
  const effect = refundEffect(ticketRow.id, ticketRow.transaction_id);
  const earlier = await refundsOf(ctx.admin, ticketRow.id);
  const open = earlier.find(r => r.status !== 'sent');
  if (open) {
    throw refusalFor(open);
  }
  const done = earlier.find(r => r.effect_key === effect);
  // Payments from before the last refund already went back.
  const refundedUpTo = earlier.find(r => r !== done)?.created_at ?? null;
  const paid = await ticketPayments(ctx, event.id, ticketRow, refundedUpTo);
  if (done) {
    // The money for this purchase already went back but the ticket is still
    // paid (cancelling it failed then): finish that, and send nothing.
    await cancelRefundedTicket(ctx, event.id, ticketRow.id, paid);
    return done;
  }
  const amountBtc = paid.reduce((sum, p) => sum + Number(p.amount_btc || 0), 0);

  const base = {
    event_id: event.id,
    kind: 'refund' as const,
    role_id: null,
    attendee_id: ticketRow.id,
    recipient_user_id: buyerId,
    amount: null,
    currency: null,
    note: cleanNote(params.note),
  };

  let claim: EventPayout;
  let paymentHash: string | null = null;
  if (params.method === 'lightning') {
    if (!(amountBtc > 0)) {
      throw new PayoutError(
        'No settled payment found for this ticket — refund it another way',
        'invalid'
      );
    }
    const username = await usernameOf(ctx.admin, buyerId as string);
    claim = await claimPayout(
      ctx.admin,
      ctx.organizerId,
      effect,
      { ...base, amount_btc: amountBtc, method: 'lightning' },
      'pending'
    );
    paymentHash = (await sendClaimed(ctx, claim, username, amountBtc, `Refund — ${event.title}`))
      .paymentHash;
  } else {
    claim = await claimPayout(
      ctx.admin,
      ctx.organizerId,
      effect,
      { ...base, amount_btc: amountBtc > 0 ? amountBtc : null, method: 'other' },
      'pending'
    );
  }

  try {
    await cancelRefundedTicket(ctx, event.id, ticketRow.id, paid);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown';
    // When the money already went back the record must say so, even though
    // the ticket could not be cancelled; asking again finishes it (above).
    await closeClaim(
      ctx.admin,
      claim.id,
      params.method === 'lightning'
        ? {
            status: 'sent',
            payment_hash: paymentHash,
            note: `Sent, but the ticket was not cancelled: ${reason}`.slice(
              0,
              EVENT_PAYOUT_NOTE_MAX
            ),
          }
        : { status: 'failed', note: reason.slice(0, EVENT_PAYOUT_NOTE_MAX) }
    );
    throw error;
  }
  const row = await closeClaim(ctx.admin, claim.id, { status: 'sent', payment_hash: paymentHash });
  if (buyerId) {
    await notifyPaid(buyerId, event, 'refund', params.method === 'lightning' ? 'sent' : 'recorded');
  }
  return row;
}

/** Everything paid out of an event, newest first — organizer's view (RLS). */
export async function listPayouts(
  supabase: AnySupabaseClient,
  eventId: string
): Promise<EventPayout[]> {
  const { data } = await supabase
    .from(DATABASE_TABLES.EVENT_PAYOUTS)
    .select(
      'id, kind, role_id, attendee_id, recipient_user_id, amount, currency, amount_btc, method, status, note, created_at'
    )
    .eq('event_id', eventId)
    .order('created_at', { ascending: false });
  return (data ?? []) as EventPayout[];
}

export async function notifyPaid(
  userId: string,
  event: { id: string; title: string },
  what: 'crew' | 'refund',
  how: 'sent' | 'recorded'
) {
  const sentence = {
    crew: {
      sent: 'your crew fee was sent to your wallet.',
      recorded: 'the organizer recorded paying your crew fee outside OrangeCat.',
    },
    refund: {
      sent: 'your ticket was refunded to your wallet.',
      recorded:
        'your ticket was cancelled and the organizer gave the money back outside OrangeCat.',
    },
  }[what][how];
  await NotificationDispatcher.dispatch({
    userId,
    type: 'payment',
    title: what === 'refund' ? 'Ticket refunded' : 'Crew fee paid',
    message: `${event.title}: ${sentence}`,
    actionUrl: ROUTES.EVENTS.VIEW(event.id),
    sourceEntityType: 'event',
    sourceEntityId: event.id,
  });
}
