/**
 * Whose clock a planner page reads and writes in: the zone the person set
 * for themselves (Settings → bot rules), else the one their browser reports.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { getBotSettings } from '@/services/companions/rules';
import { logger } from '@/utils/logger';
import { isValidTimeZone } from '@/utils/timezone';

/** Where a person is when they set no zone and the browser sent none: the product is Swiss. */
export const FALLBACK_ZONE = 'Europe/Zurich';

export async function plannerZone(
  supabase: AnySupabaseClient,
  userId: string,
  offered: string | null | undefined
): Promise<string | null> {
  const own = (await getBotSettings(supabase, userId).catch(() => null))?.timeZone;
  return own ?? (isValidTimeZone(offered) ? offered : await seenZone(supabase, userId));
}

/** The zone their browser reported last, for work that has no browser to ask. */
async function seenZone(supabase: AnySupabaseClient, userId: string): Promise<string | null> {
  try {
    const { data } = await fromTable(supabase, DATABASE_TABLES.USER_AI_PREFERENCES)
      .select('seen_time_zone')
      .eq('user_id', userId)
      .maybeSingle();
    const zone = (data as { seen_time_zone?: unknown } | null)?.seen_time_zone;
    return typeof zone === 'string' && isValidTimeZone(zone) ? zone : null;
  } catch {
    return null;
  }
}

/**
 * Keep the zone a browser just reported, for the turns a bot takes alone.
 * Writes only when it changed. Never fails the page it was sent with.
 */
export async function rememberZone(
  supabase: AnySupabaseClient,
  userId: string,
  offered: string | null | undefined
): Promise<void> {
  if (!offered || offered.length > 64 || !isValidTimeZone(offered)) {
    return;
  }
  try {
    if ((await seenZone(supabase, userId)) === offered) {
      return;
    }
    const { error } = await fromTable(supabase, DATABASE_TABLES.USER_AI_PREFERENCES).upsert(
      { user_id: userId, seen_time_zone: offered },
      { onConflict: 'user_id' }
    );
    if (error) {
      throw error;
    }
  } catch (error) {
    logger.warn('time zone not kept', { userId, error }, 'PlannerZone');
  }
}

/**
 * The clock a hand reads and writes in when a model asks for it: the zone the
 * person saved, else the one their turn carries, else the fallback. A person
 * who never set one is not in UTC: a time the model wrote with no offset was
 * stored as UTC and showed an hour late in Zurich (dogfooded 2026-12-03).
 */
export async function handZone(
  supabase: AnySupabaseClient,
  userId: string,
  offered?: string | null
): Promise<string> {
  return (await plannerZone(supabase, userId, offered)) ?? FALLBACK_ZONE;
}
