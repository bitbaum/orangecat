/**
 * Fetch User Stats for Recommendations
 *
 * Encapsulates all parallel DB queries and result processing that feed
 * buildUserContext. Extracted from /api/users/me/stats to keep the route thin.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ENTITY_REGISTRY,
  ENTITY_TYPES,
  getTableName,
  type EntityType,
} from '@/config/entity-registry';
import { STATUS } from '@/config/database-constants';
import { DATABASE_TABLES, OWN_PROFILE_VIEW } from '@/config/database-tables';
import { getUserActorId } from '@/domain/actors';
import type { AnySupabaseClient } from '@/lib/supabase/types';

interface ProfileRecord {
  id: string;
  username: string | null;
  name: string | null;
  bio: string | null;
  avatar_url: string | null;
  bitcoin_address: string | null;
  lightning_address: string | null;
  website: string | null;
  location: string | null;
  preferred_currency: string | null;
}

interface UserStatsData {
  profile: ProfileRecord;
  entityCounts: Partial<Record<EntityType, number>>;
  hasWallet: boolean;
  /** An active way to be paid besides Bitcoin (Twint, PayPal, a bank account…). */
  hasOtherWay: boolean;
  daysSinceLastActivity: number | null;
  hasPublishedEntities: boolean;
  wishlistItemCount: number;
}

/** Fetch profile + actor then all parallel stats for a user. */
export async function fetchUserStats(
  supabase: SupabaseClient,
  userId: string
): Promise<UserStatsData | null> {
  const [profileResult, actorResult] = await Promise.all([
    // The owner-scoped view: this runs as `authenticated` via /api/users/me/stats
    // and `select('*')` on the table would now hit the revoked private columns
    // (20260917163100). `userId` is always the session user here, and the view
    // is confined to auth.uid() anyway, so the filter is redundant but harmless.
    supabase.from(OWN_PROFILE_VIEW).select('*').eq('id', userId).single(),
    getUserActorId(supabase as unknown as AnySupabaseClient, userId),
  ]);

  const profile = profileResult.data as ProfileRecord | null;
  if (profileResult.error || !profile) {
    return null;
  }

  // actorResult is now the id itself — getUserActorId returns string | null.
  const actorId = actorResult ?? undefined;

  // Parallel entity counts for all registered types (except wallet)
  const entityCountPromises = ENTITY_TYPES.filter(type => type !== 'wallet').map(
    async (entityType: EntityType) => {
      const meta = ENTITY_REGISTRY[entityType];
      try {
        let query = supabase.from(meta.tableName).select('id', {
          count: 'exact',
          head: true,
        });
        if (meta.userIdField === 'actor_id' && actorId) {
          query = query.eq('actor_id', actorId);
        } else if (meta.userIdField !== 'actor_id') {
          query = query.eq(meta.userIdField, userId);
        }
        const { count, error } = await query;
        return { entityType, count: error ? 0 : count || 0 };
      } catch {
        return { entityType, count: 0 };
      }
    }
  );

  const walletCountPromise = supabase
    .from(DATABASE_TABLES.WALLETS)
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    // A switched-off wallet receives nothing: "get paid" is not done by it.
    .eq('is_active', true);

  // Twint, PayPal, a bank account: money can land there too, so "get paid" is
  // done by one of these as much as by a wallet.
  const otherWayCountPromise = supabase
    .from(DATABASE_TABLES.PAYMENT_METHODS)
    .select('id', { count: 'exact', head: true })
    .eq('profile_id', userId)
    .eq('is_active', true);

  const wishlistItemsPromise = actorId
    ? supabase
        .from(DATABASE_TABLES.WISHLIST_ITEMS)
        .select('id, wishlists!inner(actor_id)', { count: 'exact', head: true })
        .eq('wishlists.actor_id', actorId)
    : Promise.resolve({ count: 0 });

  const recentProjectPromise = actorId
    ? supabase
        .from(getTableName('project'))
        .select('updated_at')
        .eq('actor_id', actorId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .single()
    : Promise.resolve({ data: null });

  const publishedCountPromise = actorId
    ? supabase
        .from(getTableName('project'))
        .select('id', { count: 'exact', head: true })
        .eq('actor_id', actorId)
        .eq('status', STATUS.PROJECTS.ACTIVE)
    : Promise.resolve({ count: 0 });

  const [
    entityCountResults,
    walletResult,
    otherWayResult,
    wishlistItemsResult,
    recentProjectResult,
    publishedResult,
  ] = await Promise.all([
    Promise.all(entityCountPromises),
    walletCountPromise,
    otherWayCountPromise,
    wishlistItemsPromise,
    recentProjectPromise,
    publishedCountPromise,
  ]);

  // Aggregate entity counts
  const entityCounts: Partial<Record<EntityType, number>> = {};
  for (const { entityType, count } of entityCountResults) {
    entityCounts[entityType] = count;
  }

  const hasWallet =
    (walletResult.count ?? 0) > 0 || !!profile.bitcoin_address || !!profile.lightning_address;
  const hasOtherWay = (otherWayResult.count ?? 0) > 0;
  const wishlistItemCount = wishlistItemsResult.count || 0;
  const hasPublishedEntities = (publishedResult.count ?? 0) > 0;

  let daysSinceLastActivity: number | null = null;
  const recentProject = recentProjectResult.data as { updated_at: string } | null;
  if (recentProject?.updated_at) {
    const ms = Date.now() - new Date(recentProject.updated_at).getTime();
    daysSinceLastActivity = Math.floor(ms / (1000 * 60 * 60 * 24));
  }

  return {
    profile,
    entityCounts,
    hasWallet,
    hasOtherWay,
    daysSinceLastActivity,
    hasPublishedEntities,
    wishlistItemCount,
  };
}
