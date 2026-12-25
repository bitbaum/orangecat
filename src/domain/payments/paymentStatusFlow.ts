/**
 * Payment Flow — Status Detection & Confirmation
 *
 * Polling/reconciliation against the payment rails plus the manual
 * buyer/seller confirmation fallback for undetectable rails.
 * Extracted from paymentFlowService.ts (pure move).
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { getEntityMetadata, type EntityType } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import { logger } from '@/utils/logger';
import { getAdminClient } from '@/lib/supabase/admin';
import { isBeyondClaimWindow } from './intentExpiry';
import {
  checkNWCPaymentStatus,
  checkOnchainPaymentStatus,
  checkLnurlVerifyPaymentStatus,
} from './paymentStatusService';
import type {
  PaymentStatusResult,
  PaymentIntentStatus,
  PaymentIntent,
  PublicPaymentStatusResult,
} from './types';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { hashPublicStatusToken, updatePaymentStatus } from './paymentFlowHelpers';
import { handlePaymentConfirmed } from './paymentSettlement';
import { paidAmountLabel, paidWith } from './amountLabel';
import { payerLabel } from './payerLabel';
import { tellPayer } from './claimAnswers';
import { findTicketForPayment, guestTicketPath } from '@/domain/events/tickets';
import { orderRef } from '@/domain/commerce/orders';

/**
 * Check payment status. For NWC, does active lookup; for others, returns DB status.
 */
export async function checkPaymentStatus(
  supabase: SupabaseClient,
  paymentIntentId: string,
  userId: string
): Promise<PaymentStatusResult> {
  // Fetch the payment intent
  const { data: pi } = await supabase
    .from(DATABASE_TABLES.PAYMENT_INTENTS)
    .select('*')
    .eq('id', paymentIntentId)
    .single();

  if (!pi) {
    throw new Error('Payment not found');
  }

  // Verify access (buyer or seller)
  if (pi.buyer_id !== userId && pi.seller_id !== userId) {
    throw new Error('Access denied');
  }

  return refreshPaymentStatus(pi as PaymentIntent);
}

export async function checkPublicPaymentStatus(
  paymentIntentId: string,
  token: string
): Promise<PublicPaymentStatusResult> {
  const admin = getAdminClient() as unknown as SupabaseClient;
  const { data: pi } = await admin
    .from(DATABASE_TABLES.PAYMENT_INTENTS)
    .select('*')
    .eq('id', paymentIntentId)
    .eq('public_status_token_hash', hashPublicStatusToken(token))
    .maybeSingle();

  if (!pi) {
    throw new Error('Payment not found');
  }

  const result = await refreshPaymentStatus(pi as PaymentIntent);
  return {
    ...result,
    requires_recipient_confirmation: result.status === STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED,
    ...(await guestTicketLink(admin, pi as PaymentIntent, result.status)),
    ...(await guestOrderRef(admin, pi as PaymentIntent, result.status)),
  };
}

/** A buyer without an account gets the order's reference on their receipt. */
async function guestOrderRef(
  admin: SupabaseClient,
  pi: PaymentIntent,
  status: string
): Promise<{ order_ref?: string }> {
  if (
    status !== STATUS.PAYMENT_INTENTS.PAID ||
    pi.intent_kind !== 'purchase' ||
    pi.entity_type === 'event'
  ) {
    return {};
  }
  const { data } = await admin
    .from(DATABASE_TABLES.ORDERS)
    .select('id')
    .eq('payment_intent_id', pi.id)
    .maybeSingle();
  return data?.id ? { order_ref: orderRef(data.id as string) } : {};
}

/** A guest who paid for a ticket is sent to it: the status poll carries the link. */
async function guestTicketLink(
  admin: SupabaseClient,
  pi: PaymentIntent,
  status: string
): Promise<{ guest_ticket_path?: string }> {
  if (status !== STATUS.PAYMENT_INTENTS.PAID || pi.entity_type !== 'event' || !pi.guest_name) {
    return {};
  }
  const ticket = await findTicketForPayment(admin, pi.entity_id, pi.id);
  return ticket ? { guest_ticket_path: guestTicketPath(pi.entity_id, ticket.ticket_code) } : {};
}

/**
 * Asked, once, whether this recipient may receive another claim.
 *
 * Injected rather than imported: rate limiting is infrastructure, and pulling
 * it in here would drag the limiter (limitkit and its store) into the payments
 * domain — wrong layer, and it breaks every domain test that has no business
 * knowing about it. The HTTP layer owns the policy; the domain owns WHEN it is
 * asked.
 */
export type ClaimGuard = (entityType: string, entityId: string) => Promise<boolean>;

export async function acknowledgePublicPayment(
  paymentIntentId: string,
  token: string,
  claimGuard?: ClaimGuard
): Promise<PublicPaymentStatusResult> {
  const admin = getAdminClient() as unknown as SupabaseClient;
  const { data: pi } = await admin
    .from(DATABASE_TABLES.PAYMENT_INTENTS)
    .select('*')
    .eq('id', paymentIntentId)
    .eq('public_status_token_hash', hashPublicStatusToken(token))
    .maybeSingle();

  if (!pi) {
    throw new Error('Payment not found');
  }
  if (pi.payment_method !== 'lightning_address' || pi.lnurl_verify_url) {
    throw new Error('This payment is confirmed automatically');
  }
  if (pi.status === STATUS.PAYMENT_INTENTS.PAID) {
    return {
      status: STATUS.PAYMENT_INTENTS.PAID,
      paid_at: pi.paid_at,
      requires_recipient_confirmation: false,
    };
  }
  // Expiry bounds when the invoice could be PAID, not when payment can be
  // REPORTED. A payer who paid just before the bolt11 died must still be able
  // to say so — the claim is testimony the recipient confirms or declines, so
  // accepting it late risks nothing. Refuse only once the claim window has
  // also closed.
  if (
    pi.status === STATUS.PAYMENT_INTENTS.EXPIRED ||
    pi.status === STATUS.PAYMENT_INTENTS.FAILED ||
    isBeyondClaimWindow(pi.expires_at)
  ) {
    if (
      pi.status !== STATUS.PAYMENT_INTENTS.EXPIRED &&
      pi.status !== STATUS.PAYMENT_INTENTS.FAILED
    ) {
      await updatePaymentStatus(paymentIntentId, STATUS.PAYMENT_INTENTS.EXPIRED);
    }
    throw new Error('This payment request has expired');
  }
  if (pi.status === STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED) {
    return {
      status: STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED,
      paid_at: null,
      requires_recipient_confirmation: true,
    };
  }

  // Bound claims per RECIPIENT, not per caller — the abuse shape is many
  // addresses aimed at one seller's confirmation queue, which the caller-keyed
  // budget in front of this cannot see. Asked only on the real transition: the
  // idempotent re-claim paths above return before here, cost an attacker
  // nothing, and so must not consume a genuine payer's allowance either.
  if (claimGuard) {
    // A payment to a person has no listing: the person is the recipient to bound.
    const allowed = await claimGuard(
      (pi.entity_type as string) ?? 'profile',
      (pi.entity_id as string) ?? (pi.seller_id as string)
    );
    if (!allowed) {
      throw new Error('Too many payment claims for this recipient');
    }
  }

  await updatePaymentStatus(paymentIntentId, STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED);
  await notifyRecipientOfClaim(pi as PaymentIntent);
  return {
    status: STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED,
    paid_at: null,
    requires_recipient_confirmation: true,
  };
}

/**
 * Tell the recipient a payer claims to have paid. Never fails the claim.
 *
 * A claim needs the recipient's action to settle (they confirm receipt in
 * their wallet); a claim nobody sees rots in buyer_confirmed forever. Called
 * only on the actual transition into BUYER_CONFIRMED, never on idempotent
 * re-claims, so the recipient is notified at most once per intent.
 */
/** Who is claiming to have paid, in the recipient's words. */
export function claimant(pi: Pick<PaymentIntent, 'intent_kind' | 'guest_name'>): string {
  if (pi.intent_kind === 'tip') {
    return pi.guest_name?.trim() || 'Someone';
  }
  if (pi.intent_kind !== 'purchase') {
    return pi.guest_name?.trim() || 'A supporter';
  }
  const name = pi.guest_name?.trim();
  return name ? `${name} (a buyer without an account)` : 'A buyer';
}

/** The screen with the "Received" button on it: the listing, or Requests for a payment to a person. */
function whereClaimsAreAnswered(pi: PaymentIntent): string {
  return pi.entity_type && pi.entity_id
    ? `${getEntityMetadata(pi.entity_type as EntityType).publicBasePath}/${pi.entity_id}`
    : ROUTES.REQUESTS;
}

export async function notifyRecipientOfClaim(pi: PaymentIntent): Promise<void> {
  try {
    await sendClaimNotice(pi);
  } catch (error) {
    // The claim is recorded and shown where it is answered; a lost note must not undo it.
    logger.warn('payment claim notification failed', { error: String(error) }, 'Payments');
  }
}

async function sendClaimNotice(pi: PaymentIntent): Promise<void> {
  const about = pi.description?.split(': ')[1];
  const forWhat = about ? ` for ${about}` : pi.entity_type ? ' for your listing' : '';
  const amount = await paidAmountLabel(pi.seller_id, pi);
  const app = paidWith(pi);
  // In another app the name is how the recipient finds the payment, and a payer
  // with an account has just told this person they paid them.
  const known =
    app && pi.buyer_id
      ? await payerLabel(getAdminClient() as unknown as SupabaseClient, pi.buyer_id)
      : null;
  const who = known ?? claimant(pi);
  await NotificationDispatcher.dispatch({
    userId: pi.seller_id,
    type: 'payment',
    title: `Payment reported: ${amount}`,
    // A purchase is claimed by a buyer (named, when they bought without an
    // account); support by a supporter.
    message: `${who} says they've paid ${amount}${forWhat}${app ? ` with ${app}` : ''}. Check ${app ?? 'your wallet'}, then confirm it arrived.`,
    // No amount_btc: the Receive screen reads that key as money that has landed.
    data: { paymentIntentId: pi.id, kind: 'buyer_claim' },
    sourceEntityType: (pi.entity_type as EntityType) ?? undefined,
    sourceEntityId: pi.entity_id ?? undefined,
    // One place answers every payment made in another app: the owner of a listing
    // without a Bitcoin wallet has no confirm panel on its page.
    actionUrl: app ? ROUTES.REQUESTS : whereClaimsAreAnswered(pi),
  });
}

async function refreshPaymentStatus(pi: PaymentIntent): Promise<PaymentStatusResult> {
  const terminalStatuses = new Set<PaymentIntentStatus>([
    STATUS.PAYMENT_INTENTS.PAID,
    STATUS.PAYMENT_INTENTS.EXPIRED,
    STATUS.PAYMENT_INTENTS.FAILED,
    STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED,
  ]);
  if (terminalStatuses.has(pi.status)) {
    return { status: pi.status, paid_at: pi.paid_at };
  }

  // NOTE: expiry is evaluated AFTER asking the rail, at the end of this
  // function. Declaring "expired" first meant a payment that landed in the last
  // seconds before expiry — with nobody polling at that moment — was recorded as
  // expired even though the money had arrived in the recipient's wallet. The
  // invoice deadline governs whether a NEW payment can be made; it says nothing
  // about whether one already was, and verify endpoints still report settled
  // afterwards. Ask first, expire only on a genuine no.

  if (pi.payment_method === 'nwc' && pi.payment_hash) {
    const paid = await checkNWCPaymentStatus(pi);
    if (paid) {
      await handlePaymentConfirmed(pi);
      return { status: STATUS.PAYMENT_INTENTS.PAID, paid_at: new Date().toISOString() };
    }
  }

  if (pi.payment_method === 'lightning_address' && pi.lnurl_verify_url) {
    const paid = await checkLnurlVerifyPaymentStatus(pi);
    if (paid) {
      await handlePaymentConfirmed(pi);
      return { status: STATUS.PAYMENT_INTENTS.PAID, paid_at: new Date().toISOString() };
    }
  }

  if (pi.payment_method === 'onchain' && pi.onchain_address) {
    const onchainStatus = await checkOnchainPaymentStatus(pi);
    if (onchainStatus === 'confirmed') {
      await handlePaymentConfirmed(pi);
      return { status: STATUS.PAYMENT_INTENTS.PAID, paid_at: new Date().toISOString() };
    }
    if (
      onchainStatus === 'in_mempool' &&
      pi.status !== STATUS.PAYMENT_INTENTS.PENDING_CONFIRMATION
    ) {
      await updatePaymentStatus(pi.id, STATUS.PAYMENT_INTENTS.PENDING_CONFIRMATION);
      return { status: STATUS.PAYMENT_INTENTS.PENDING_CONFIRMATION, paid_at: null };
    }
  }

  // A bare Lightning address (no verify URL) is undetectable — no rail was
  // asked above, so "expired" here would be a guess, and terminalizing early
  // would refuse the buyer's own "I've paid" claim while the claim window is
  // still open. Only once the invoice is dead AND the window has closed is
  // "expired" a fact: no new payment possible, no claim forthcoming.
  const undetectable = pi.payment_method === 'lightning_address' && !pi.lnurl_verify_url;
  if (undetectable) {
    if (isBeyondClaimWindow(pi.expires_at)) {
      await updatePaymentStatus(pi.id, STATUS.PAYMENT_INTENTS.EXPIRED);
      return { status: STATUS.PAYMENT_INTENTS.EXPIRED, paid_at: null };
    }
    return { status: pi.status, paid_at: pi.paid_at };
  }

  // The rail says no payment arrived. Only now is expiry the truth.
  if (pi.expires_at && new Date(pi.expires_at) < new Date()) {
    await updatePaymentStatus(pi.id, STATUS.PAYMENT_INTENTS.EXPIRED);
    return { status: STATUS.PAYMENT_INTENTS.EXPIRED, paid_at: null };
  }

  return { status: pi.status, paid_at: pi.paid_at };
}

/**
 * Reconcile one payment intent against its rail — the single detection path,
 * shared by the payer's browser poll and the background sweep.
 *
 * Deliberately NOT a second implementation: a copy would drift, and then two
 * parts of the product would disagree about whether money arrived.
 */
export async function reconcilePaymentIntent(pi: PaymentIntent): Promise<PaymentStatusResult> {
  return refreshPaymentStatus(pi);
}

/**
 * Buyer's manual "I've paid" fallback — ONLY for a bare Lightning address with no
 * LUD-21 verify URL, the single rail we cannot confirm automatically. Every other
 * method (NWC, verify-capable Lightning addresses, on-chain) is detected by
 * checkPaymentStatus, so manual confirmation is refused there: the buyer's word
 * must never override a trustworthy on-rail signal.
 */
export async function buyerConfirmPayment(
  supabase: SupabaseClient,
  paymentIntentId: string,
  buyerId: string
): Promise<PaymentStatusResult> {
  const { data: pi } = await supabase
    .from(DATABASE_TABLES.PAYMENT_INTENTS)
    .select('*')
    .eq('id', paymentIntentId)
    .eq('buyer_id', buyerId)
    .single();

  if (!pi) {
    throw new Error('Payment not found');
  }

  if (pi.status === STATUS.PAYMENT_INTENTS.PAID) {
    return { status: STATUS.PAYMENT_INTENTS.PAID, paid_at: pi.paid_at };
  }

  // Already claimed — idempotent, and no second notification to the recipient.
  if (pi.status === STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED) {
    return { status: STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED, paid_at: null };
  }

  // Guard the trust boundary: only a bare Lightning address (no LUD-21 verify
  // URL) is genuinely undetectable. NWC (relay lookup), verify-capable Lightning
  // addresses, and on-chain (mempool confirmation) are all confirmed by
  // checkPaymentStatus — accepting the buyer's self-attestation there would let
  // the weakest signal flip an order to paid over a trustworthy one. Refuse it.
  const isUndetectable = pi.payment_method === 'lightning_address' && !pi.lnurl_verify_url;
  if (!isUndetectable) {
    throw new Error(
      'This payment is confirmed automatically — please wait for detection instead of confirming manually.'
    );
  }

  // Mark as buyer_confirmed — seller verifies in their wallet
  await updatePaymentStatus(paymentIntentId, STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED);
  await notifyRecipientOfClaim(pi as PaymentIntent);

  return { status: STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED, paid_at: null };
}

/** Seller-side half of the fallback for Lightning Addresses without LUD-21. */
export async function sellerConfirmPayment(
  supabase: SupabaseClient,
  paymentIntentId: string,
  sellerId: string
): Promise<PaymentStatusResult> {
  const { data: pi } = await supabase
    .from(DATABASE_TABLES.PAYMENT_INTENTS)
    .select('*')
    .eq('id', paymentIntentId)
    .eq('seller_id', sellerId)
    .maybeSingle();

  if (!pi) {
    throw new Error('Payment not found');
  }
  const undetectable =
    pi.payment_method === 'direct' ||
    (pi.payment_method === 'lightning_address' && !pi.lnurl_verify_url);
  if (pi.status !== STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED || !undetectable) {
    throw new Error('Payment is not awaiting recipient confirmation');
  }

  await handlePaymentConfirmed(pi as PaymentIntent);
  await tellPayer(pi as PaymentIntent, true);
  return { status: STATUS.PAYMENT_INTENTS.PAID, paid_at: new Date().toISOString() };
}
