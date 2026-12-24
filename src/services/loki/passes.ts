/**
 * The Loki passes as OrangeCat products, kept as src/config/loki-passes.ts
 * says. Loki's plan buttons lead to `/loki-pass/<plan>`; the product behind
 * that address is found, corrected or made here, so there is no list of product
 * ids to copy between two servers and no script to remember after a price
 * changes.
 *
 * Only the catalogue decides anything: a visitor can cause the same row to be
 * written with the same values, and nothing else.
 */
import { LOKI_PASSES, SELLER_USERNAME, type LokiPlan } from '@/config/loki-passes';
import { DATABASE_TABLES } from '@/config/database-tables';
import { getUserActorId } from '@/domain/actors';
import { getAdminClient } from '@/lib/supabase/admin';
import { looseClient, type LooseClient } from '@/lib/supabase/untyped';
import { getEntityMetadata } from '@/config/entity-registry';
import { logger } from '@/utils/logger';

/** Every visitor would otherwise be a write. */
const FRESH_MS = 10 * 60_000;
const known = new Map<LokiPlan, { id: string; at: number }>();

/** The id of the product to buy for this plan; null when it is not for sale. */
export async function lokiPassProductId(
  plan: LokiPlan,
  db: LooseClient = looseClient(getAdminClient()),
  now = Date.now()
): Promise<string | null> {
  const hit = known.get(plan);
  if (hit && now - hit.at < FRESH_MS) {
    return hit.id;
  }
  const pass = LOKI_PASSES.find(p => p.plan === plan);
  if (!pass || pass.price === null) {
    return null;
  }

  const seller = await db
    .from(DATABASE_TABLES.PROFILES)
    .select('id')
    .eq('username', SELLER_USERNAME)
    .maybeSingle();
  const userId = typeof seller.data?.id === 'string' ? seller.data.id : null;
  const actorId = userId ? await getUserActorId(db, userId) : null;
  if (!userId || !actorId) {
    logger.error('[loki-pass] the selling account was not found', { seller: SELLER_USERNAME });
    return null;
  }

  const products = getEntityMetadata('product').tableName;
  const row = {
    user_id: userId,
    actor_id: actorId,
    title: pass.title,
    description: pass.description,
    price: pass.price,
    currency: pass.currency,
    product_type: 'digital',
    status: 'active',
    // Reached from Loki's own pricing page, not browsed on OrangeCat.
    show_on_profile: false,
    tags: pass.tags,
    is_test: false,
  };
  // The oldest one: two first visitors at once may have made two.
  const found = await db
    .from(products)
    .select('id')
    .eq('actor_id', actorId)
    .contains('tags', pass.tags)
    .order('created_at', { ascending: true })
    .limit(1);
  if (found.error) {
    logger.error('[loki-pass] lookup failed', { plan, error: found.error.message });
    return null;
  }
  const existing = found.data?.[0]?.id;
  const saved =
    typeof existing === 'string'
      ? await db.from(products).update(row).eq('id', existing).select('id').single()
      : await db.from(products).insert(row).select('id').single();
  const id = saved.data?.id;
  if (saved.error || typeof id !== 'string') {
    logger.error('[loki-pass] not saved', { plan, error: saved.error?.message });
    return null;
  }
  known.set(plan, { id, at: now });
  return id;
}
