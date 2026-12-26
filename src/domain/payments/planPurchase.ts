/**
 * Buying a plan of one of our other apps (src/config/plan-products.ts): what
 * every purchase path asks before it makes an invoice, and writes down after.
 */
import { planOrderIn, planStart } from '@/config/plan-products';
import { boughtPlan, notePlanPurchase } from '@/services/plans/deliveries';
import { PlanNeedsOrderError } from './knownPaymentErrors';

export interface PlanPurchase {
  /** Call once the payment exists, before its code is handed out. */
  note: (paymentIntentId: string) => Promise<void>;
}

/**
 * Null for everything that is not a plan. Throws {@link PlanNeedsOrderError}
 * when the plan can only be started for an order the buyer did not come with:
 * refused here, before anyone pays for something nobody could be given.
 */
export async function planPurchase(
  entityType: string | null,
  entityId: string | null,
  sellerId: string | null,
  cookies: string | null | undefined
): Promise<PlanPurchase | null> {
  const plan = await boughtPlan(entityType, entityId, sellerId);
  if (!plan) {
    return null;
  }
  const came = planOrderIn(cookies);
  const order = came && came.app === plan.app && came.plan === plan.plan ? came.order : null;
  if (planStart(plan) && !order) {
    throw new PlanNeedsOrderError();
  }
  return { note: id => notePlanPurchase(id, plan, order) };
}
