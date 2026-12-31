/**
 * An event payment happens once.
 *
 * Paying a crew fee or refunding a ticket is one effect with one key. The key
 * is claimed in the database BEFORE any money moves: a row with that key is
 * inserted as 'pending', and a unique index lets only one such row be open or
 * sent at a time. Two clicks, two tabs or a retried request therefore meet the
 * first claim instead of sending again. Only after the wallet answered does
 * the row become 'sent', 'failed' (a plain no: the key is free again) or
 * 'unconfirmed' (no answer: the money may have moved, so the key stays taken
 * until the organizer has looked in their wallet and said what happened).
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import type { EventPayoutMethod, EventPayoutStatus } from '@/config/event-payouts';
import { looseClient } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';

/** A refusal with a sentence the organizer can act on. */
export class PayoutError extends Error {
  constructor(
    message: string,
    readonly code:
      'forbidden' | 'not_found' | 'invalid' | 'already' | 'send_failed' | 'unconfirmed',
    /** The payment that waits for the organizer's word, when there is one. */
    readonly payoutId?: string
  ) {
    super(message);
  }
}

export interface EventPayout {
  id: string;
  kind: 'crew' | 'refund';
  role_id: string | null;
  attendee_id: string | null;
  /** Null for a refund to a guest, who has no account. */
  recipient_user_id: string | null;
  amount: number | null;
  currency: string | null;
  amount_btc: number | null;
  method: EventPayoutMethod;
  status: EventPayoutStatus;
  note: string | null;
  created_at: string;
}

export type NewPayout = Omit<EventPayout, 'id' | 'created_at' | 'status'> & { event_id: string };

/** One fee for one person in one role. */
export const crewEffect = (roleId: string, userId: string) => `crew:${roleId}:${userId}`;
/** One refund for one purchase of a ticket (a ticket bought again is a new purchase). */
export const refundEffect = (attendeeId: string, purchaseId: string | null) =>
  `refund:${attendeeId}:${purchaseId ?? 'ticket'}`;

/** A claim that holds its key: something is being sent, may have been sent, or was. */
export const HOLDING_STATUSES: EventPayoutStatus[] = ['pending', 'unconfirmed', 'sent'];

/**
 * How long a claim may stay 'pending' before the organizer may settle it by
 * hand: longer than any send takes, so only a request that died is that old.
 */
export const PENDING_IS_STALE_AFTER_MS = 2 * 60_000;

const UNIQUE_VIOLATION = '23505';

export const UNCONFIRMED_SENTENCE =
  "We couldn't confirm this payment in time. It may still have gone through: check your wallet's history, then say here whether it arrived.";

/** What to tell the organizer about the payment that already holds the key. */
export function refusalFor(existing: EventPayout | null): PayoutError {
  if (!existing || existing.status === 'sent') {
    return new PayoutError(
      existing?.kind === 'refund'
        ? 'This ticket was already refunded'
        : 'Already paid for this role',
      'already'
    );
  }
  const age = Date.now() - new Date(existing.created_at).getTime();
  if (existing.status === 'pending' && age < PENDING_IS_STALE_AFTER_MS) {
    return new PayoutError('This payment is being sent right now', 'already');
  }
  return new PayoutError(UNCONFIRMED_SENTENCE, 'unconfirmed', existing.id);
}

/** The payment that holds this key, if any. */
export async function holderOf(
  admin: AnySupabaseClient,
  effectKey: string
): Promise<EventPayout | null> {
  const { data } = await looseClient(admin)
    .from(DATABASE_TABLES.EVENT_PAYOUTS)
    .select('*')
    .eq('effect_key', effectKey)
    .in('status', HOLDING_STATUSES)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as EventPayout | null) ?? null;
}

/**
 * Claim the effect. Returns the claimed row, or throws: the key is already
 * held (with what to tell the organizer), or the claim could not be written,
 * in which case nothing is sent. No claim, no money.
 */
export async function claimPayout(
  admin: AnySupabaseClient,
  organizerId: string,
  effectKey: string,
  row: NewPayout,
  status: 'pending' | 'sent'
): Promise<EventPayout> {
  const { data, error } = await looseClient(admin)
    .from(DATABASE_TABLES.EVENT_PAYOUTS)
    .insert({ ...row, status, effect_key: effectKey, created_by: organizerId })
    .select('*')
    .single();
  if (!error && data) {
    return data as EventPayout;
  }
  if ((error as { code?: string } | null)?.code === UNIQUE_VIOLATION) {
    throw refusalFor(await holderOf(admin, effectKey));
  }
  throw new PayoutError(
    'The payment could not be started. Nothing was sent; try again.',
    'invalid'
  );
}

/**
 * Close a claim with what happened. Only an open claim is changed: a payment
 * already recorded as sent is never turned into anything else by a late answer.
 */
export async function closeClaim(
  admin: AnySupabaseClient,
  payoutId: string,
  patch: {
    status: 'sent' | 'unconfirmed' | 'failed';
    payment_hash?: string | null;
    note?: string | null;
  }
): Promise<EventPayout> {
  const table = () => looseClient(admin).from(DATABASE_TABLES.EVENT_PAYOUTS);
  const { data, error } = await table()
    .update(patch)
    .eq('id', payoutId)
    .in('status', ['pending', 'unconfirmed'])
    .select('*')
    .maybeSingle();
  if (data) {
    return data as EventPayout;
  }
  if (!error) {
    const { data: settled } = await table().select('*').eq('id', payoutId).maybeSingle();
    if (settled) {
      return settled as EventPayout;
    }
  }
  // The money may already have moved; never hide that the record failed.
  throw new PayoutError(
    `${patch.status === 'sent' ? 'Paid, but the record' : 'The record of this payment'} could not be saved: ${error?.message ?? 'not found'}`,
    'invalid',
    payoutId
  );
}
