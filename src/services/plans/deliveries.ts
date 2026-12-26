/**
 * A paid plan, started in the app it is for, and not forgotten until it is.
 *
 * The payment and the plan live on two servers. The payment is settled here
 * first, so the start is written down before it is sent (`plan_deliveries`)
 * and sent again until the other app says yes. Both apps grant once per
 * payment, so sending twice is safe and not sending is the only mistake.
 *
 * Two things call this: the settlement of a payment, at once, and the worker
 * that runs every minute, for whatever did not get through.
 */
import { STATUS } from '@/config/database-constants';
import { DATABASE_TABLES } from '@/config/database-tables';
import { PLAN_SELLER_USER_ID, planOf, type PlanProduct } from '@/config/plan-products';
import { ROUTES } from '@/config/routes';
import type { PaymentIntent } from '@/domain/payments/types';
import { getAdminClient } from '@/lib/supabase/admin';
import { looseClient } from '@/lib/supabase/untyped';
import { sendLokiGrant } from '@/services/loki/entitlement-notify';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { logger } from '@/utils/logger';
import { sendHeidiReceipt } from './heidi';
import { planProductRow } from './product';

const LOG = 'PlanDeliveries';
const MINUTE = 60_000;
/** Minutes to wait after each try; the last one repeats for as long as it takes. */
const WAITS = [1, 1, 2, 5, 15, 60];
/** After this many tries the seller hears of it. */
const TELL_AFTER = 5;
const LOOK_BACK_MS = 7 * 24 * 60 * MINUTE;

export const waitAfter = (attempts: number): number =>
  WAITS[Math.min(Math.max(attempts, 1), WAITS.length) - 1] * MINUTE;

interface Delivery extends PlanProduct {
  payment_intent_id: string;
  price: number | string;
  currency: string;
  order_ref: string | null;
  paid_at: string | null;
  delivered_at: string | null;
  attempts: number;
}

const db = () => looseClient(getAdminClient());

type BoughtPlan = PlanProduct & { price: number; currency: string };

/** The plan this product is, with its price; null for everything else that is sold here. */
export async function boughtPlan(
  entityType: string | null,
  entityId: string | null,
  sellerId: string | null
): Promise<BoughtPlan | null> {
  if (entityType !== 'product' || !entityId || sellerId !== PLAN_SELLER_USER_ID) {
    return null;
  }
  const product = await planProductRow(entityId);
  const plan = product && planOf(product.tags, sellerId);
  return plan ? { ...plan, price: product.price, currency: product.currency } : null;
}

const rowOf = ({ app, plan, days, price, currency }: BoughtPlan) => ({
  app,
  plan,
  days,
  price,
  currency,
});

/** Write down what is being bought and for which order, as the payment starts. */
export async function notePlanPurchase(
  paymentIntentId: string,
  plan: BoughtPlan,
  order: string | null
): Promise<void> {
  const { error } = await db()
    .from(DATABASE_TABLES.PLAN_DELIVERIES)
    .upsert(
      { payment_intent_id: paymentIntentId, ...rowOf(plan), order_ref: order },
      { onConflict: 'payment_intent_id' }
    );
  if (error) {
    throw new Error(`plan purchase not noted: ${error.message}`);
  }
}

async function read(paymentIntentId: string): Promise<Delivery | null> {
  const { data, error } = await db()
    .from(DATABASE_TABLES.PLAN_DELIVERIES)
    .select('*')
    .eq('payment_intent_id', paymentIntentId)
    .maybeSingle();
  if (error) {
    throw new Error(`plan delivery not read: ${error.message}`);
  }
  return data as unknown as Delivery | null;
}

/** A payment has settled. If it was for a plan, start the plan. Never throws. */
export async function startPaidPlan(pi: PaymentIntent): Promise<void> {
  try {
    if (pi.intent_kind !== 'purchase') {
      return;
    }
    const plan = await boughtPlan(pi.entity_type, pi.entity_id, pi.seller_id);
    if (!plan) {
      return;
    }
    if (!(await read(pi.id))) {
      await notePlanPurchase(pi.id, plan, null);
    }
    const now = new Date().toISOString();
    const { error } = await db()
      .from(DATABASE_TABLES.PLAN_DELIVERIES)
      .update({ paid_at: pi.paid_at ?? now, next_attempt_at: now })
      .eq('payment_intent_id', pi.id)
      .is('paid_at', null);
    if (error) {
      throw new Error(error.message);
    }
    const delivery = await read(pi.id);
    if (delivery && !delivery.delivered_at) {
      await deliver(delivery, pi);
    }
  } catch (error) {
    // The worker finds this payment again within a minute.
    logger.error('A paid plan was not started yet', { piId: pi.id, error: String(error) }, LOG);
  }
}

async function send(delivery: Delivery, pi: PaymentIntent) {
  if (delivery.app === 'loki') {
    return sendLokiGrant(pi, { plan: delivery.plan, periodDays: delivery.days });
  }
  if (!delivery.order_ref || !delivery.paid_at) {
    return { ok: false, status: null, error: 'no order to start it for' };
  }
  return sendHeidiReceipt({
    paymentId: delivery.payment_intent_id,
    order: delivery.order_ref,
    plan: delivery.plan,
    days: delivery.days,
    price: Number(delivery.price),
    currency: delivery.currency,
    paidAt: new Date(delivery.paid_at).toISOString(),
  });
}

/** One try. The row's own count is the lock: of two observers, one sends. */
async function deliver(delivery: Delivery, pi: PaymentIntent): Promise<boolean> {
  const attempts = delivery.attempts + 1;
  const claimed = await db()
    .from(DATABASE_TABLES.PLAN_DELIVERIES)
    .update({ attempts, next_attempt_at: new Date(Date.now() + waitAfter(attempts)).toISOString() })
    .eq('payment_intent_id', delivery.payment_intent_id)
    .eq('attempts', delivery.attempts)
    .is('delivered_at', null)
    .select('payment_intent_id');
  if (claimed.error || !claimed.data?.length) {
    return false;
  }
  const result = await send(delivery, pi);
  const { error } = await db()
    .from(DATABASE_TABLES.PLAN_DELIVERIES)
    .update(
      result.ok
        ? { delivered_at: new Date().toISOString(), last_error: null }
        : { last_error: `${result.status ?? 'no answer'}: ${result.error ?? ''}`.slice(0, 400) }
    )
    .eq('payment_intent_id', delivery.payment_intent_id);
  if (error) {
    logger.error('Plan delivery not recorded', { piId: pi.id, error: error.message }, LOG);
  }
  const facts = { piId: pi.id, app: delivery.app, plan: delivery.plan, attempts };
  if (result.ok) {
    logger.info('Paid plan started', facts, LOG);
    return true;
  }
  logger.warn('Paid plan not started, will try again', { ...facts, status: result.status }, LOG);
  if (attempts === TELL_AFTER) {
    const app = delivery.app === 'heidi' ? 'Heidi' : 'Loki';
    void NotificationDispatcher.dispatch({
      userId: pi.seller_id,
      type: 'payment',
      title: `A paid ${app} plan has not started yet`,
      message: `${app} has not confirmed it after ${attempts} tries. It is tried again every hour.`,
      data: { paymentIntentId: pi.id },
      actionUrl: ROUTES.DASHBOARD.ORDERS,
    });
  }
  return false;
}

/** Everything paid that has not started: payments nobody wrote down, then those whose time has come. */
export async function runPlanDeliveries(now = new Date()): Promise<{ due: number; done: number }> {
  const recent = await db()
    .from(DATABASE_TABLES.PAYMENT_INTENTS)
    .select('*')
    .eq('seller_id', PLAN_SELLER_USER_ID)
    .eq('intent_kind', 'purchase')
    .eq('entity_type', 'product')
    .eq('status', STATUS.PAYMENT_INTENTS.PAID)
    .gte('paid_at', new Date(now.getTime() - LOOK_BACK_MS).toISOString())
    .order('paid_at', { ascending: false })
    .limit(200);
  if (recent.error) {
    throw new Error(`paid plans not read: ${recent.error.message}`);
  }
  const paid = (recent.data ?? []) as unknown as PaymentIntent[];
  if (paid.length > 0) {
    const noted = await db()
      .from(DATABASE_TABLES.PLAN_DELIVERIES)
      .select('payment_intent_id')
      .in(
        'payment_intent_id',
        paid.map(pi => pi.id)
      )
      .not('paid_at', 'is', null);
    if (noted.error) {
      throw new Error(`plan deliveries not read: ${noted.error.message}`);
    }
    const known = new Set((noted.data ?? []).map(row => row.payment_intent_id));
    for (const pi of paid.filter(p => !known.has(p.id))) {
      await startPaidPlan(pi);
    }
  }

  const { data, error } = await db()
    .from(DATABASE_TABLES.PLAN_DELIVERIES)
    .select('*')
    .not('paid_at', 'is', null)
    .is('delivered_at', null)
    .lte('next_attempt_at', now.toISOString())
    .order('next_attempt_at', { ascending: true })
    .limit(20);
  if (error) {
    throw new Error(`due plan deliveries not read: ${error.message}`);
  }
  const due = (data ?? []) as unknown as Delivery[];
  let done = 0;
  for (const delivery of due) {
    const found = await db()
      .from(DATABASE_TABLES.PAYMENT_INTENTS)
      .select('*')
      .eq('id', delivery.payment_intent_id)
      .maybeSingle();
    if (found.data && (await deliver(delivery, found.data as unknown as PaymentIntent))) {
      done += 1;
    }
  }
  return { due: due.length, done };
}
