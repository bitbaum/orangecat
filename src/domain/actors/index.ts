/**
 * Actor Domain Helpers
 *
 * ONE query for "which actor is this user", and two intents over it.
 *
 * There were five: this file, `getOrCreateUserActor`, and three byte-identical
 * inline copies in projectStore, the loans queries and the post composer. They
 * disagreed about the things that matter — whether a missing row means `null`
 * or means "create one", whether a database error is reported or swallowed, and
 * whether `actor_type` is filtered at all (this one did not, and depended on a
 * constraint it never mentioned).
 *
 * WHY THIS DOES NOT USE maybeSingle()
 *
 * Nothing makes a user's actor unique. `idx_actors_user_id` is a plain partial
 * index, not a unique one, so several `actor_type='user'` rows for one person
 * are possible — and on 2026-09-18 one account had six of them.
 *
 * PostgREST answers `maybeSingle()` with the SAME error code for "no rows" and
 * for "too many": HTTP 406, `PGRST116`, differing only in a human-readable
 * `details` string ("The result contains 0 rows" / "6 rows"). `getOrCreateUserActor`
 * tested `code !== 'PGRST116'` before creating, so "six rows" read as "none" and
 * it minted a seventh — which made the next lookup ambiguous too. The duplicates
 * were not a coincidence; the code manufactured them.
 *
 * So: order and take the first. That answers 0, 1 and many without a 406, it is
 * deterministic (the oldest actor wins, so a person's identity does not change
 * under them), and `getOrCreateUserActor` can only create when the row count is
 * genuinely zero.
 */

import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { DATABASE_TABLES } from '@/config/database-tables';
import { logger } from '@/utils/logger';
import { escapeLike } from '@/lib/db/likePattern';

/** What the lookup found, distinguishing "nothing" from "the query failed". */
export type UserActorLookup =
  | { ok: true; actorId: string | null; duplicates: number; actorIds: string[] }
  | { ok: false; actorId: null };

/**
 * The one query. Callers that need to tell a failure from an absence use this;
 * everything else wants `getUserActorId` below.
 */
export async function lookupUserActor(
  supabase: AnySupabaseClient,
  userId: string
): Promise<UserActorLookup> {
  const { data, error } = (await fromTable(supabase, DATABASE_TABLES.ACTORS)
    .select('id')
    .eq('user_id', userId)
    .eq('actor_type', 'user')
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })) as {
    data: Array<{ id: string }> | null;
    error: { message?: string } | null;
  };

  if (error) {
    // Previously swallowed. An outage that silently reads as "this person is
    // not the author" is its own bug, and it is invisible without this line.
    logger.error('Actor lookup failed', { error: error.message, userId }, 'Actors');
    return { ok: false, actorId: null };
  }

  const rows = data ?? [];
  if (rows.length > 1) {
    logger.warn(
      'User has more than one actor; using the oldest',
      { userId, count: rows.length },
      'Actors'
    );
  }

  return {
    ok: true,
    actorId: rows[0]?.id ?? null,
    duplicates: rows.length,
    actorIds: rows.map(r => r.id),
  };
}

/**
 * The primary actor id for a user, or null.
 *
 * Null means BOTH "no actor" and "the lookup failed" — deliberately, because
 * every caller uses it to decide what this person may see or own, and failing
 * closed is the right default there. The failure is no longer silent: it is
 * logged in `lookupUserActor`.
 */
export async function getUserActorId(
  supabase: AnySupabaseClient,
  userId: string
): Promise<string | null> {
  const result = await lookupUserActor(supabase, userId);
  return result.actorId;
}

/** The person behind a user actor; null for a group's actor or none. */
export async function userOfActor(
  supabase: AnySupabaseClient,
  actorId: string
): Promise<string | null> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.ACTORS)
    .select('user_id')
    .eq('id', actorId)
    .eq('actor_type', 'user')
    .maybeSingle();
  return ((data as { user_id: string | null } | null)?.user_id ?? null) || null;
}

/**
 * Every user actor this person holds, oldest first — for reads that must find
 * rows recorded against a duplicate as well as the primary (their own deals,
 * say). Empty on failure, which reads as "nothing of yours", the closed side.
 */
export async function getUserActorIds(
  supabase: AnySupabaseClient,
  userId: string
): Promise<string[]> {
  const result = await lookupUserActor(supabase, userId);
  return result.ok ? result.actorIds : [];
}

/**
 * Whether this actor is one of the person's own user actors.
 *
 * An actor id is never an auth user id, so `row.actor_id === user.id` is always
 * false: an owner check written that way lets a person rate their own wishlist
 * and hides their own "add proof" button. Ask this instead. False on a failed
 * lookup, the closed side.
 */
export async function userHoldsActor(
  supabase: AnySupabaseClient,
  userId: string,
  actorId: string | null | undefined
): Promise<boolean> {
  if (!actorId) {
    return false;
  }
  const ids = await getUserActorIds(supabase, userId);
  return ids.includes(actorId);
}

/** A person found by the handle someone typed: an account, or a placeholder with a claim. */
export interface HandleActor {
  actorId: string;
  /** The account behind it; null for an unclaimed placeholder. */
  userId: string | null;
  claimed: boolean;
}

const HANDLE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/** "@Maria-K" → "maria-k"; null when it cannot be a handle (spaces, symbols). */
export function normalizeHandle(raw: string | null | undefined): string | null {
  const handle = (raw ?? '').trim().replace(/^@/, '').toLowerCase();
  return HANDLE.test(handle) ? handle : null;
}

/**
 * Who a typed handle names, with or without its "@": an account's username,
 * else an unclaimed placeholder's page address (its slug, `/profiles/<slug>`).
 * Null when nobody has it. A placeholder is found so that adding "jd-test"
 * attaches the profile already made for that person instead of minting a
 * second one with a second claim link (QA, 2026-12-04).
 */
export async function findActorByHandle(
  supabase: AnySupabaseClient,
  raw: string
): Promise<HandleActor | null> {
  const handle = normalizeHandle(raw);
  if (!handle) {
    return null;
  }
  const { data: profiles } = (await fromTable(supabase, DATABASE_TABLES.PROFILES)
    .select('id')
    .ilike('username', escapeLike(handle))
    .limit(1)) as { data: Array<{ id: string }> | null };
  const userId = profiles?.[0]?.id;
  if (userId) {
    const actorId = await getUserActorId(supabase, userId);
    return actorId ? { actorId, userId, claimed: true } : null;
  }
  const { data: placeholders } = (await fromTable(supabase, DATABASE_TABLES.ACTORS)
    .select('id')
    .eq('actor_type', 'unclaimed')
    .ilike('slug', escapeLike(handle))
    .limit(1)) as { data: Array<{ id: string }> | null };
  const placeholder = placeholders?.[0]?.id;
  if (placeholder) {
    return { actorId: placeholder, userId: null, claimed: false };
  }
  // A placeholder's page address is its slug, made from the NAME it was set up
  // under; the handle the steward means for it is the claim's suggested
  // username ("QA TEST person 2" lives at /profiles/qa-test-person-2, and is
  // @qa-andrew-jd-test2 once claimed). Typing that handle must find the same
  // person, not mint a second one with a second claim link.
  const { data: claims } = (await fromTable(supabase, DATABASE_TABLES.PROFILE_CLAIMS)
    .select('actor_id')
    .eq('status', 'pending')
    .eq('suggested_username', handle)
    .order('created_at', { ascending: true })
    .limit(1)) as { data: Array<{ actor_id: string | null }> | null };
  const viaClaim = claims?.[0]?.actor_id;
  return viaClaim ? { actorId: viaClaim, userId: null, claimed: false } : null;
}
