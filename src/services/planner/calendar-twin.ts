/**
 * An entry the person's calendar already holds for the same thing: the Cat's
 * code and the model both hold calendar_add, so one request can arrive twice.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { ENTRY_COLUMNS, type EntryRow } from './entry-shape';

const TWIN_WINDOW_MS = 10 * 60_000;
const TWIN_SPAN_MS = 2 * 3_600_000;

/**
 * An entry of theirs with this title, made in the last minutes, starting
 * within two hours of this one (a model that forgot the zone is an hour off).
 */
export async function recentTwin(
  supabase: AnySupabaseClient,
  userId: string,
  title: string,
  startsAt: string
): Promise<EntryRow | null> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES)
    .select(ENTRY_COLUMNS)
    .eq('user_id', userId)
    .gte('created_at', new Date(Date.now() - TWIN_WINDOW_MS).toISOString())
    .limit(20);
  const rows = Array.isArray(data) ? (data as EntryRow[]) : [];
  const same = (t: string) => t.trim().toLowerCase() === title.trim().toLowerCase();
  return (
    rows.find(
      r => same(r.title) && Math.abs(Date.parse(r.starts_at) - Date.parse(startsAt)) <= TWIN_SPAN_MS
    ) ?? null
  );
}
