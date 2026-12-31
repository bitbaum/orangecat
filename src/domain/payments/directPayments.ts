/**
 * Paying in another app: Twint, PayPal, a bank, Zcash.
 *
 * OrangeCat cannot see these arrive, so the record starts with the payer's word
 * ("I've paid") and is settled by the word of the person paid ("It arrived").
 * It is a payment intent like any other, so an order, a contribution, stock and
 * a ticket follow from the one settlement path (handlePaymentConfirmed), not
 * from a second one.
 *
 * Nothing is written before the claim: showing somebody a Twint number is not a
 * payment, and would leave a trail of purchases nobody made.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { ACCOUNT_PURCHASE_COPY, grantsToAnAccount } from '@/config/account-bound-products';
import { getEntityMetadata, type EntityType } from '@/config/entity-registry';
import { takesOtherWays } from '@/config/payment-flow';
import { PAYMENT_METHODS } from '@/config/payment-methods';
import { EVENT_SPAN_COLUMNS, eventHasEnded } from '@/domain/events/time';
import { getSeatsLeft } from '@/domain/events/tickets';
import { getAdminClient } from '@/lib/supabase/admin';
import { convertToBtcOrNull } from '@/services/currency/rates.server';
import { logger } from '@/utils/logger';
import { assertWithinContributionTerms } from './contributionTerms';
import { ContributionOutsideTermsError, PlanNeedsOrderError } from './knownPaymentErrors';
import { getEntityTitle, hashPublicStatusToken, statedPrice } from './paymentFlowHelpers';
import { findActivePaymentMethod } from './paymentMethodsService';
import { notifyRecipientOfClaim, type ClaimGuard } from './paymentStatusFlow';
import type { InitiatePublicSupportResult, PaymentIntent, PaymentIntentKind } from './types';
import { planPurchase } from './planPurchase';
import { getSellerUserId } from './walletResolutionService';
import { productIsSoldOut, SOLD_OUT_MESSAGE } from './stock';

export class DirectPaymentError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 | 429 | 503
  ) {
    super(message);
    this.name = 'DirectPaymentError';
  }
}

export interface DirectPaymentInput {
  /** A person, or a listing. */
  to: { userId: string } | { entityType: EntityType; entityId: string };
  /** The recipient's own row (payment_methods.id) the payer used. */
  wayId: string;
  /** Null for a payer without an account. */
  payerId: string | null;
  /** What was paid, where the payer chooses it. A price is read from the listing. */
  amount?: { value: number; currency: string };
  /** Who paid, from a payer without an account: how the recipient finds the payment. */
  name?: string;
  note?: string;
  /** The request's cookies: a plan for another app is bought for the order in them. */
  cookies?: string | null;
}

interface Target {
  sellerId: string;
  entityType: EntityType | null;
  entityId: string | null;
  kind: PaymentIntentKind;
  title: string | null;
  description: string;
  stated: { value: number; currency: string };
}

const NEEDS_AMOUNT = new DirectPaymentError('Say how much you paid', 400);

function chosenAmount(input: DirectPaymentInput): Target['stated'] {
  const { amount } = input;
  if (!amount || !Number.isFinite(amount.value) || amount.value <= 0) {
    throw NEEDS_AMOUNT;
  }
  return { value: amount.value, currency: amount.currency.toUpperCase() };
}

/** A listing, as this viewer may pay it: visible to them, payable this way, at its price. */
async function resolveListing(
  viewer: SupabaseClient,
  input: DirectPaymentInput,
  entityType: EntityType,
  entityId: string
): Promise<Target> {
  const meta = getEntityMetadata(entityType);
  const isEvent = entityType === 'event';
  // The viewer's own read is the publication gate, as in initiatePayment.
  const { data: visible } = await viewer
    .from(meta.tableName)
    .select(isEvent ? `id, ${EVENT_SPAN_COLUMNS}` : 'id')
    .eq('id', entityId)
    .maybeSingle();
  if (!visible) {
    throw new DirectPaymentError(`${meta.name} not found`, 404);
  }
  const price =
    meta.paymentPattern === 'fixed_price' ? await statedPrice(entityType, entityId) : null;
  if (
    !takesOtherWays(entityType, 1) ||
    (!price && !meta.canReceiveSupport && meta.paymentPattern !== 'contribution')
  ) {
    throw new DirectPaymentError('This cannot be paid here', 400);
  }

  if (price && isEvent) {
    if (eventHasEnded(visible as unknown as Record<string, unknown>)) {
      throw new DirectPaymentError('This event has ended', 409);
    }
    if ((await getSeatsLeft(viewer, entityId)) === 0) {
      throw new DirectPaymentError('This event is sold out', 409);
    }
  }
  if (price && (await productIsSoldOut(entityType, entityId))) {
    throw new DirectPaymentError(SOLD_OUT_MESSAGE, 409);
  }
  if (price && !input.payerId) {
    if (!input.name?.trim()) {
      throw new DirectPaymentError('Tell them your name, so they can find your payment', 400);
    }
    if (entityType === 'product') {
      const { data: product } = await (getAdminClient() as unknown as SupabaseClient)
        .from(meta.tableName)
        .select('tags')
        .eq('id', entityId)
        .maybeSingle();
      if (grantsToAnAccount((product as { tags?: unknown } | null)?.tags)) {
        throw new DirectPaymentError(ACCOUNT_PURCHASE_COPY.refusal, 409);
      }
    }
  }

  const sellerId = await getSellerUserId(viewer, entityType, entityId);
  if (!sellerId) {
    throw new DirectPaymentError('This page has no owner to pay', 409);
  }
  const title = await getEntityTitle(viewer, entityType, entityId);
  return {
    sellerId,
    entityType,
    entityId,
    kind: price ? 'purchase' : 'support',
    title,
    description: `${price ? meta.name : 'Support'}: ${title}`,
    stated: price ?? chosenAmount(input),
  };
}

function resolvePerson(input: DirectPaymentInput, userId: string): Target {
  return {
    sellerId: userId,
    entityType: null,
    entityId: null,
    kind: 'tip',
    title: null,
    description: input.note?.trim() ? `Payment: ${input.note.trim()}` : 'Payment',
    stated: chosenAmount(input),
  };
}

/** The same claim, already waiting for its answer: a second tap must not make a second order. */
async function openClaim(
  admin: SupabaseClient,
  payerId: string,
  target: Target,
  method: string
): Promise<PaymentIntent | null> {
  const query = admin
    .from(DATABASE_TABLES.PAYMENT_INTENTS)
    .select('*')
    .eq('buyer_id', payerId)
    .eq('seller_id', target.sellerId)
    .eq('payment_method', 'direct')
    .eq('direct_method', method)
    .eq('status', STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED)
    .eq('stated_amount', target.stated.value)
    .eq('stated_currency', target.stated.currency);
  const { data } = await (
    target.entityId ? query.eq('entity_id', target.entityId) : query.is('entity_id', null)
  )
    .limit(1)
    .maybeSingle();
  return (data as PaymentIntent | null) ?? null;
}

/** The order or the contribution that settlement will complete. */
async function writeRecord(
  admin: SupabaseClient,
  intent: PaymentIntent,
  target: Target,
  input: DirectPaymentInput
): Promise<void> {
  if (target.kind === 'tip') {
    return;
  }
  const shared = {
    payment_intent_id: intent.id,
    entity_type: target.entityType,
    entity_id: target.entityId,
    amount_btc: intent.amount_btc,
  };
  const { error } =
    target.kind === 'purchase'
      ? await admin.from(DATABASE_TABLES.ORDERS).insert({
          ...shared,
          buyer_id: input.payerId,
          seller_id: target.sellerId,
          entity_title: target.title,
          status: STATUS.ORDERS.PENDING_PAYMENT,
          buyer_note: input.note?.trim() || null,
        })
      : await admin.from(DATABASE_TABLES.CONTRIBUTIONS).insert({
          ...shared,
          contributor_id: input.payerId,
          message: input.note?.trim() || null,
          is_anonymous: !input.payerId,
        });
  if (error) {
    // A claim with no order behind it would be confirmed into nothing.
    await admin.from(DATABASE_TABLES.PAYMENT_INTENTS).delete().eq('id', intent.id);
    logger.error('Could not record a direct payment', { intentId: intent.id, error }, 'Payments');
    throw new Error('Could not record that payment');
  }
}

/**
 * The payer says they paid in another app. `viewer` is the payer's own client,
 * or a sessionless one.
 */
export async function reportDirectPayment(
  viewer: SupabaseClient,
  input: DirectPaymentInput,
  claimGuard: ClaimGuard
): Promise<InitiatePublicSupportResult> {
  const target =
    'userId' in input.to
      ? resolvePerson(input, input.to.userId)
      : await resolveListing(viewer, input, input.to.entityType, input.to.entityId);
  const plan =
    target.kind === 'purchase'
      ? await planPurchase(
          target.entityType,
          target.entityId,
          target.sellerId,
          input.cookies
        ).catch(error => {
          throw error instanceof PlanNeedsOrderError
            ? new DirectPaymentError(error.message, 409)
            : error;
        })
      : null;
  if (target.sellerId === input.payerId && !plan) {
    throw new DirectPaymentError('This is your own page', 400);
  }
  const way = await findActivePaymentMethod(target.sellerId, input.wayId);
  if (!way) {
    throw new DirectPaymentError('They no longer take payments this way', 409);
  }

  const { value, currency } = target.stated;
  const btc = await convertToBtcOrNull(value, currency);
  if (btc === null || !(Number(btc.toFixed(8)) > 0)) {
    throw new DirectPaymentError(
      'That amount cannot be recorded right now. Try again in a minute.',
      503
    );
  }
  const amountBtc = Number(btc.toFixed(8));
  if (target.kind === 'support' && target.entityType && target.entityId) {
    try {
      await assertWithinContributionTerms(target.entityType, target.entityId, amountBtc);
    } catch (error) {
      if (error instanceof ContributionOutsideTermsError) {
        throw new DirectPaymentError(error.message, 400);
      }
      throw error;
    }
  }

  const admin = getAdminClient() as unknown as SupabaseClient;
  const token = randomBytes(32).toString('base64url');
  const waiting = input.payerId ? await openClaim(admin, input.payerId, target, way.method) : null;
  if (waiting) {
    // The first tap's token is not stored anywhere readable; this one replaces it.
    await admin
      .from(DATABASE_TABLES.PAYMENT_INTENTS)
      .update({ public_status_token_hash: hashPublicStatusToken(token) })
      .eq('id', waiting.id);
    await plan?.note(waiting.id);
    return asResult(waiting, token);
  }
  if (!(await claimGuard(target.entityType ?? 'profile', target.entityId ?? target.sellerId))) {
    throw new DirectPaymentError(
      'Too many payments are being reported here. Try again later.',
      429
    );
  }

  const { data, error } = await admin
    .from(DATABASE_TABLES.PAYMENT_INTENTS)
    .insert({
      buyer_id: input.payerId,
      guest_name: input.payerId ? null : input.name?.trim() || null,
      seller_id: target.sellerId,
      entity_type: target.entityType,
      entity_id: target.entityId,
      amount_btc: amountBtc,
      payment_method: 'direct',
      direct_method: way.method,
      stated_amount: value,
      stated_currency: currency,
      intent_kind: target.kind,
      status: STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED,
      description: target.description,
      public_status_token_hash: hashPublicStatusToken(token),
    })
    .select()
    .single();
  if (error || !data) {
    logger.error('Could not record a direct payment', { error }, 'Payments');
    throw new Error('Could not record that payment');
  }
  const intent = data as PaymentIntent;
  await plan?.note(intent.id);
  await writeRecord(admin, intent, target, input);
  await notifyRecipientOfClaim(intent);
  return asResult(intent, token);
}

/** The shape every account-free payment answers with, so one hook follows them all. */
function asResult(intent: PaymentIntent, token: string): InitiatePublicSupportResult {
  return {
    payment_intent: {
      id: intent.id,
      amount_btc: Number(intent.amount_btc),
      payment_method: 'direct',
      status: intent.status,
      expires_at: null,
      can_acknowledge: false,
    },
    status_token: token,
    qr_data: '',
    method_label: intent.direct_method ? PAYMENT_METHODS[intent.direct_method].name : '',
    expires_in_seconds: null,
  };
}
