/**
 * Supporter plan granter — OrangeCat's own pass-product checkout.
 *
 * Mirrors the Loki entitlement pattern (a product tagged for a plan →
 * on Bitcoin settlement, grant a time-boxed plan) but writes the grant LOCALLY
 * to user_plans instead of HTTP-notifying a sibling product. A Supporter
 * product carries two tags: `supporter-plan` and `supporter-days:<n>`. When it
 * settles, the buyer's user_plans row is upgraded to tier 'pro' (a raised daily
 * Cat cap) until now + n days. BTC has no native recurring, so a "subscription"
 * is a renewable time-boxed pass — buying again before expiry stacks the time.
 *
 * Fire-and-forget from handlePaymentConfirmed; never throws, never blocks
 * settlement. Inert in practice until a Supporter product exists and the
 * platform wallet (PLATFORM_NWC_URI) can receive — same gate as Cat Credits.
 */
import { getAdminClient } from '@/lib/supabase/admin';
import { looseClient } from '@/lib/supabase/untyped';
import { DATABASE_TABLES } from '@/config/database-tables';
import { getEntityMetadata, type EntityType } from '@/config/entity-registry';
import { CAT_SUPPORTER_DAILY_LIMIT } from '@/config/cat-plans';
import { logger } from '@/utils/logger';
import type { PaymentIntent } from '@/domain/payments/types';
import { parseSupporterPass } from '@/config/account-bound-products';
import { PLAN_SELLER_USER_ID } from '@/config/plan-products';

const DAY_MS = 24 * 60 * 60 * 1000;

// parseSupporterPass lives in the config SSOT (the purchase paths read the
// same tags to know a pass needs an account), re-exported for importers.
export { parseSupporterPass };

export async function grantSupporterPlan(pi: PaymentIntent): Promise<void> {
  if (pi.entity_type !== 'product' || pi.seller_id !== PLAN_SELLER_USER_ID) {
    return;
  } // only products of our own account carry a plan

  try {
    const admin = getAdminClient();

    const meta = getEntityMetadata('product' as EntityType);
    const { data: product } = await looseClient(admin)
      .from(meta.tableName)
      .select('tags')
      .eq('id', pi.entity_id)
      .single();
    const pass = parseSupporterPass(product?.tags);
    if (!pass) {
      return;
    } // a normal product sale, not a Supporter pass

    // buyer_id is nullable on the intent and is passed through as-is: a null
    // buyer matches no plan row and the upsert below then fails user_plans'
    // NOT NULL, which is logged and returns. Typed as the column's type so the
    // queries type-check without widening the client.
    const buyerId = pi.buyer_id as string;

    // Idempotent: the same settled invoice must never extend twice. The
    // terminal-status short-circuit in checkPaymentStatus already fires this
    // once per intent; guarding on last_invoice_id is belt-and-suspenders.
    const { data: current } = await admin
      .from(DATABASE_TABLES.USER_PLANS)
      .select('expires_at, last_invoice_id')
      .eq('user_id', buyerId)
      .maybeSingle();
    if (current?.last_invoice_id === pi.id) {
      return;
    }

    const now = new Date();
    // Renewing before expiry stacks: extend from the later of now / current expiry.
    const base =
      current?.expires_at && new Date(current.expires_at) > now
        ? new Date(current.expires_at)
        : now;
    const expiresAt = new Date(base.getTime() + pass.days * DAY_MS);
    // user_plans.payment_method CHECK allows only lightning | onchain | manual.
    const paymentMethod =
      pi.payment_method === 'onchain'
        ? 'onchain'
        : pi.payment_method === 'direct'
          ? 'manual'
          : 'lightning';

    const { error } = await admin.from(DATABASE_TABLES.USER_PLANS).upsert(
      {
        user_id: buyerId,
        tier: 'pro',
        daily_limit: CAT_SUPPORTER_DAILY_LIMIT,
        expires_at: expiresAt.toISOString(),
        started_at: now.toISOString(),
        payment_method: paymentMethod,
        last_invoice_id: pi.id,
        updated_at: now.toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (error) {
      logger.warn('[supporter] grant upsert failed', { piId: pi.id, error }, 'supporter');
      return;
    }
    logger.info(
      '[supporter] granted',
      { userId: pi.buyer_id, days: pass.days, expiresAt: expiresAt.toISOString() },
      'supporter'
    );
  } catch (err) {
    logger.error(
      '[supporter] grant failed (non-fatal)',
      { piId: pi.id, error: (err as Error).message },
      'supporter'
    );
  }
}
