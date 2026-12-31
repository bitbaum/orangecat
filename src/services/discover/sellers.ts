/**
 * Whose each listing on the shelf is, so one seller cannot fill "Just listed"
 * (./window.ts, rule 3). The search engine does not say who listed a thing,
 * so the owner column of each kind (the registry's) is read for the handful
 * of rows the shelf holds: one small query per kind, cached with the shelf.
 *
 * A read that fails leaves those listings without a seller, and the row is
 * then shown uncut: the page is worth more than the rule.
 */

import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import type { PublicHit } from '@/services/search/public-search';
import { logger } from '@/utils/logger';
import { hitKey, type Sellers } from './window';

export async function sellersOf(
  client: AnySupabaseClient,
  hits: readonly PublicHit[]
): Promise<Sellers> {
  const byType = new Map<EntityType, string[]>();
  for (const hit of hits) {
    // A person is not a listing, and has no seller but themselves.
    if (hit.type !== 'profile' && hit.type in ENTITY_REGISTRY) {
      byType.set(hit.type, [...(byType.get(hit.type) ?? []), hit.id]);
    }
  }
  const sellers: Record<string, string> = {};
  await Promise.all(
    [...byType].map(async ([type, ids]) => {
      const { tableName, userIdField } = ENTITY_REGISTRY[type];
      try {
        const { data, error } = (await fromTable(client, tableName)
          .select(`id, ${userIdField}`)
          .in('id', ids)) as { data: Array<Record<string, unknown>> | null; error: unknown };
        if (error) {
          throw error;
        }
        for (const row of data ?? []) {
          const seller = row[userIdField];
          if (typeof row.id === 'string' && typeof seller === 'string' && seller) {
            sellers[hitKey({ type, id: row.id })] = seller;
          }
        }
      } catch (error) {
        logger.warn('the sellers of a kind could not be read', { type, error }, 'Discover');
      }
    })
  );
  return sellers;
}
