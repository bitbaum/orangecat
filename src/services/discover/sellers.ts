/**
 * Whose each listing on the shelf is, so one seller cannot fill "Just listed"
 * (./window.ts, rule 3). The search engine does not say who listed a thing,
 * so the owner column of each kind (the registry's) is read for the handful
 * of rows the shelf holds: one small query per kind, cached with the shelf.
 *
 * The kinds do not name their owner alike: most hold the actor a person acts
 * as, an organization holds the account that made it. A person's actor is
 * therefore turned into their account, so a person's listings and the
 * organization they made count as one seller's. What a group owns stays the
 * group's.
 *
 * A read that fails leaves those listings without a seller, and the row is
 * then shown uncut: the page is worth more than the rule.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import type { PublicHit } from '@/services/search/public-search';
import { logger } from '@/utils/logger';
import { hitKey, type Sellers } from './window';

/** The owner column that holds an actor, not an account. */
const ACTOR_COLUMN = 'actor_id';

/** The account behind each actor that is a person; a group's actor has none. */
async function accountsOf(
  client: AnySupabaseClient,
  actors: string[]
): Promise<Map<string, string>> {
  const accounts = new Map<string, string>();
  if (actors.length === 0) {
    return accounts;
  }
  try {
    const { data, error } = (await fromTable(client, DATABASE_TABLES.ACTORS)
      .select('id, user_id')
      .in('id', actors)) as { data: Array<Record<string, unknown>> | null; error: unknown };
    if (error) {
      throw error;
    }
    for (const row of data ?? []) {
      if (typeof row.id === 'string' && typeof row.user_id === 'string' && row.user_id) {
        accounts.set(row.id, row.user_id);
      }
    }
  } catch (error) {
    // Each actor then counts for itself: a person's organization is not
    // counted with their listings, and nothing else changes.
    logger.warn('the accounts behind the sellers could not be read', { error }, 'Discover');
  }
  return accounts;
}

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
  const actors = new Set<string>();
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
            if (userIdField === ACTOR_COLUMN) {
              actors.add(seller);
            }
          }
        }
      } catch (error) {
        logger.warn('the sellers of a kind could not be read', { type, error }, 'Discover');
      }
    })
  );
  const accounts = await accountsOf(client, [...actors]);
  for (const [key, seller] of Object.entries(sellers)) {
    sellers[key] = accounts.get(seller) ?? seller;
  }
  return sellers;
}
