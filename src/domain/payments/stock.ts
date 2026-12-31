/**
 * Is there one left to sell?
 *
 * A product's stock is counted (`inventory_count` 0 or more) or not counted
 * (-1 or empty: digital goods, made to order). Settlement lowers a counted
 * stock by one and stops at zero, so the only place "sold out" can hold is
 * before an invoice is made: every way of starting a purchase asks here.
 *
 * This refuses at zero. It does not hold a unit while an invoice is open, so
 * the last unit can still be paid for by two buyers who start at the same
 * moment; the seller sees both orders.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase/admin';
import { getEntityMetadata, type EntityType } from '@/config/entity-registry';

export const SOLD_OUT_MESSAGE = 'This product is sold out';

export async function productIsSoldOut(entityType: EntityType, entityId: string): Promise<boolean> {
  if (entityType !== 'product') {
    return false;
  }
  const { data } = await (getAdminClient() as unknown as SupabaseClient)
    .from(getEntityMetadata(entityType).tableName)
    .select('inventory_count')
    .eq('id', entityId)
    .maybeSingle();
  return (data as { inventory_count?: number | null } | null)?.inventory_count === 0;
}
