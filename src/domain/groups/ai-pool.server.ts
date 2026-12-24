/**
 * Group Shared AI Pool (server-only).
 *
 * Lets a group founder/admin (e.g. a family manager) share their stored BYOK
 * AI keys with members of the group when a member has no personal key of their
 * own, capped per member per UTC day.
 *
 * Privacy invariant: members keep completely separate accounts, conversations,
 * Cat memories, and wallets. Decrypted sponsor keys stay strictly in server
 * memory during provider resolution and are never returned to clients.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { fromTable } from '@/lib/supabase/untyped';
import { createApiKeyService } from '@/services/ai/api-key-service';
import { checkGroupAdmin } from '@/domain/groups/helpers.server';
import { logger } from '@/utils/logger';
import type { AnySupabaseClient } from '@/lib/supabase/types';

export const DEFAULT_POOL_DAILY_LIMIT = 30;
export const MIN_POOL_DAILY_LIMIT = 1;
export const MAX_POOL_DAILY_LIMIT = 500;

export interface GroupAiPoolStatus {
  enabled: boolean;
  dailyLimitPerMember: number;
  sponsorName: string | null;
  sponsorIsYou: boolean;
  sponsorHasKey: boolean;
  viewerHasOwnKey: boolean;
  usedToday: number;
}

export interface SharedGroupKeyCandidate {
  provider: string;
  key: string;
  sortOrder: number;
  groupId: string;
}

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Read pool status for a member of `groupId` (never returns secrets). */
export async function getGroupAiPoolStatus(
  admin: AnySupabaseClient,
  groupId: string,
  viewerUserId: string
): Promise<GroupAiPoolStatus> {
  const today = utcToday();

  const [{ data: poolRow }, { data: viewerKeys }, { data: usageRow }] = await Promise.all([
    fromTable(admin, DATABASE_TABLES.GROUP_AI_POOLS)
      .select('sponsor_user_id, enabled, member_daily_cap')
      .eq('group_id', groupId)
      .maybeSingle(),
    admin
      .from(DATABASE_TABLES.USER_API_KEYS)
      .select('id')
      .eq('user_id', viewerUserId)
      .eq('is_valid', true)
      .eq('resting', false)
      .limit(1),
    fromTable(admin, DATABASE_TABLES.GROUP_AI_POOL_USAGE)
      .select('requests_used')
      .eq('group_id', groupId)
      .eq('user_id', viewerUserId)
      .eq('usage_date', today)
      .maybeSingle(),
  ]);

  const viewerHasOwnKey = Array.isArray(viewerKeys) && viewerKeys.length > 0;
  const usedToday = (usageRow as { requests_used?: number } | null)?.requests_used ?? 0;

  if (!poolRow) {
    return {
      enabled: false,
      dailyLimitPerMember: DEFAULT_POOL_DAILY_LIMIT,
      sponsorName: null,
      sponsorIsYou: false,
      sponsorHasKey: false,
      viewerHasOwnKey,
      usedToday,
    };
  }

  const pool = poolRow as {
    sponsor_user_id: string;
    enabled: boolean;
    member_daily_cap: number;
  };

  const [{ data: sponsorProfile }, { data: sponsorKeys }] = await Promise.all([
    admin
      .from(DATABASE_TABLES.PROFILES)
      .select('name, username')
      .eq('id', pool.sponsor_user_id)
      .maybeSingle(),
    admin
      .from(DATABASE_TABLES.USER_API_KEYS)
      .select('id')
      .eq('user_id', pool.sponsor_user_id)
      .eq('is_valid', true)
      .eq('resting', false)
      .limit(1),
  ]);

  const profile = sponsorProfile as { name?: string | null; username?: string | null } | null;
  const sponsorName = profile?.name || (profile?.username ? `@${profile.username}` : 'A member');

  return {
    enabled: Boolean(pool.enabled),
    dailyLimitPerMember: pool.member_daily_cap ?? DEFAULT_POOL_DAILY_LIMIT,
    sponsorName,
    sponsorIsYou: pool.sponsor_user_id === viewerUserId,
    sponsorHasKey: Array.isArray(sponsorKeys) && sponsorKeys.length > 0,
    viewerHasOwnKey,
    usedToday,
  };
}

export type PoolMutationResult =
  | { ok: true; status: GroupAiPoolStatus }
  | { ok: false; code: 'forbidden' | 'invalid'; message: string };

/** Enable or update a group's shared AI pool sponsored by the acting founder/admin. */
export async function upsertGroupAiPool(
  supabase: AnySupabaseClient,
  admin: AnySupabaseClient,
  groupId: string,
  actorUserId: string,
  input: { enabled: boolean; member_daily_cap: number }
): Promise<PoolMutationResult> {
  const adminRole = await checkGroupAdmin(supabase, groupId, actorUserId);
  if (!adminRole) {
    return {
      ok: false,
      code: 'forbidden',
      message: 'Only founders and admins can manage the shared AI pool.',
    };
  }

  if (input.enabled) {
    const { data: sponsorKeys } = await admin
      .from(DATABASE_TABLES.USER_API_KEYS)
      .select('id')
      .eq('user_id', actorUserId)
      .eq('is_valid', true)
      .eq('resting', false)
      .limit(1);

    if (!sponsorKeys || sponsorKeys.length === 0) {
      return {
        ok: false,
        code: 'invalid',
        message: 'Add at least one AI provider key in Settings → AI before sharing it here.',
      };
    }
  }

  const { error } = await fromTable(supabase, DATABASE_TABLES.GROUP_AI_POOLS).upsert(
    {
      group_id: groupId,
      sponsor_user_id: actorUserId,
      enabled: input.enabled,
      member_daily_cap: input.member_daily_cap,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'group_id' }
  );

  if (error) {
    logger.error('Failed to upsert group AI pool', { error, groupId }, 'Groups');
    return { ok: false, code: 'invalid', message: 'Could not save shared AI pool settings.' };
  }

  const status = await getGroupAiPoolStatus(admin, groupId, actorUserId);
  return { ok: true, status };
}

/** Disable and remove a group's shared AI pool. */
export async function deleteGroupAiPool(
  supabase: AnySupabaseClient,
  groupId: string,
  actorUserId: string
): Promise<{ ok: true } | { ok: false; code: 'forbidden' | 'invalid'; message: string }> {
  const adminRole = await checkGroupAdmin(supabase, groupId, actorUserId);
  if (!adminRole) {
    return {
      ok: false,
      code: 'forbidden',
      message: 'Only founders and admins can remove the shared AI pool.',
    };
  }

  const { error } = await fromTable(supabase, DATABASE_TABLES.GROUP_AI_POOLS)
    .delete()
    .eq('group_id', groupId);

  if (error) {
    logger.error('Failed to delete group AI pool', { error, groupId }, 'Groups');
    return { ok: false, code: 'invalid', message: 'Could not turn off the shared AI pool.' };
  }

  return { ok: true };
}

/**
 * Resolve shared BYOK keys from any group `userId` belongs to whose sponsor
 * enabled an AI pool and where `userId` is within today's per-member limit.
 *
 * Called ONLY when `userId` has no personal BYOK keys of their own. Fails open
 * to `[]` if the table is not yet migrated or no eligible pool exists.
 */
export async function resolveSharedGroupKeysForUser(
  admin: AnySupabaseClient,
  userId: string
): Promise<SharedGroupKeyCandidate[]> {
  try {
    const { data: memberships } = await admin
      .from(DATABASE_TABLES.GROUP_MEMBERS)
      .select('group_id')
      .eq('user_id', userId);

    const groupIds = ((memberships ?? []) as Array<{ group_id: string }>).map(m => m.group_id);
    if (groupIds.length === 0) {
      return [];
    }

    const { data: pools, error: poolError } = await fromTable(admin, DATABASE_TABLES.GROUP_AI_POOLS)
      .select('group_id, sponsor_user_id, member_daily_cap')
      .in('group_id', groupIds)
      .eq('enabled', true);

    if (poolError || !pools || pools.length === 0) {
      return [];
    }

    const today = utcToday();
    const { data: usageRows } = await fromTable(admin, DATABASE_TABLES.GROUP_AI_POOL_USAGE)
      .select('group_id, requests_used')
      .eq('user_id', userId)
      .eq('usage_date', today)
      .in('group_id', groupIds);

    const usageByGroup = new Map<string, number>(
      ((usageRows ?? []) as Array<{ group_id: string; requests_used: number }>).map(u => [
        u.group_id,
        u.requests_used,
      ])
    );

    const adminKeyService = createApiKeyService(admin);
    for (const pool of pools as Array<{
      group_id: string;
      sponsor_user_id: string;
      member_daily_cap: number;
    }>) {
      if (pool.sponsor_user_id === userId) {
        continue; // Sponsor uses their own keys directly.
      }
      const used = usageByGroup.get(pool.group_id) ?? 0;
      if (used >= pool.member_daily_cap) {
        continue;
      }
      const sponsorKeys = await adminKeyService.listDecryptedKeysOrdered(pool.sponsor_user_id);
      if (sponsorKeys.length === 0) {
        continue;
      }

      // Record one request against today's per-member cap (best effort).
      void fromTable(admin, DATABASE_TABLES.GROUP_AI_POOL_USAGE)
        .upsert(
          {
            group_id: pool.group_id,
            user_id: userId,
            usage_date: today,
            requests_used: used + 1,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'group_id,user_id,usage_date' }
        )
        .then(
          () => undefined,
          () => undefined
        );

      return sponsorKeys.map((k, idx) => ({
        provider: k.provider,
        key: k.key,
        sortOrder: 500 + idx,
        groupId: pool.group_id,
      }));
    }

    return [];
  } catch (err) {
    logger.warn('Shared group AI pool lookup skipped', { err, userId }, 'Cat');
    return [];
  }
}
