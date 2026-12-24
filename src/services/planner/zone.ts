/**
 * Whose clock a planner page reads and writes in: the zone the person set
 * for themselves (Settings → bot rules), else the one their browser reports.
 */
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { getBotSettings } from '@/services/companions/rules';
import { isValidTimeZone } from '@/utils/timezone';

/** Where a person is when they set no zone and the browser sent none: the product is Swiss. */
export const FALLBACK_ZONE = 'Europe/Zurich';

export async function plannerZone(
  supabase: AnySupabaseClient,
  userId: string,
  offered: string | null | undefined
): Promise<string | null> {
  const own = (await getBotSettings(supabase, userId).catch(() => null))?.timeZone;
  return own ?? (isValidTimeZone(offered) ? offered : null);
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
