/**
 * A plan of one of our apps as a product here, kept as its catalogue says.
 *
 * The app's plan button leads to an address of ours (`/loki-pass/<plan>`,
 * `/heidi-pass/<plan>`); the product behind it is found, corrected or made
 * here, so there is no list of product ids to copy between two servers and no
 * script to remember after a price changes.
 *
 * Only the catalogue decides anything: a visitor can cause the same row to be
 * written with the same values, and nothing else.
 */
import { getEntityMetadata } from '@/config/entity-registry';
import { PLAN_SELLER_USER_ID } from '@/config/plan-products';
import { getUserActorId } from '@/domain/actors';
import { getAdminClient } from '@/lib/supabase/admin';
import { looseClient, type LooseClient } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';

export interface PlanListing {
  title: string;
  description: string;
  /** Null: not known just now. A product that exists keeps the price it has. */
  price: number | null;
  /** What to ask for the first time, while the real price cannot be read. */
  fallbackPrice?: number;
  currency: string;
  tags: string[];
}

/** Every visitor would otherwise be a write. */
const FRESH_MS = 60_000;
const known = new Map<string, { id: string; at: number }>();

/** The id of the product to buy for this plan; null when it cannot be sold now. */
export async function planProductId(
  key: string,
  listing: () => Promise<PlanListing | null> | PlanListing | null,
  db: LooseClient = looseClient(getAdminClient()),
  now = Date.now()
): Promise<string | null> {
  const hit = known.get(key);
  if (hit && now - hit.at < FRESH_MS) {
    return hit.id;
  }
  const plan = await listing();
  if (!plan) {
    return null;
  }
  const actorId = await getUserActorId(db, PLAN_SELLER_USER_ID);
  if (!actorId) {
    logger.error('[plans] the selling account was not found', { key });
    return null;
  }

  const products = getEntityMetadata('product').tableName;
  // The oldest one: two first visitors at once may have made two.
  const found = await db
    .from(products)
    .select('id')
    .eq('actor_id', actorId)
    .contains('tags', plan.tags)
    .order('created_at', { ascending: true })
    .limit(1);
  if (found.error) {
    logger.error('[plans] product lookup failed', { key, error: found.error.message });
    return null;
  }
  const existing = found.data?.[0]?.id;
  const price = plan.price ?? (existing ? undefined : plan.fallbackPrice);
  const row = {
    user_id: PLAN_SELLER_USER_ID,
    actor_id: actorId,
    title: plan.title,
    description: plan.description,
    ...(price === undefined ? {} : { price }),
    currency: plan.currency,
    product_type: 'digital',
    status: 'active',
    // Reached from the app's own plans page, not browsed here.
    show_on_profile: false,
    tags: plan.tags,
    is_test: false,
  };
  const saved =
    typeof existing === 'string'
      ? await db.from(products).update(row).eq('id', existing).select('id').single()
      : await db.from(products).insert(row).select('id').single();
  const id = saved.data?.id;
  if (saved.error || typeof id !== 'string') {
    logger.error('[plans] product not saved', { key, error: saved.error?.message });
    return null;
  }
  known.set(key, { id, at: now });
  return id;
}

/** What a plan product says about itself at the moment it is bought. */
export async function planProductRow(
  productId: string,
  db: LooseClient = looseClient(getAdminClient())
): Promise<{ tags: unknown; price: number; currency: string } | null> {
  const { data, error } = await db
    .from(getEntityMetadata('product').tableName)
    .select('tags, price, currency')
    .eq('id', productId)
    .maybeSingle();
  if (error) {
    throw new Error(`plan product lookup failed: ${error.message}`);
  }
  return data
    ? { tags: data.tags, price: Number(data.price), currency: String(data.currency ?? '') }
    : null;
}
