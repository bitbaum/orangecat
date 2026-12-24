/**
 * Reading a person's own calendar entries. Every query names the owner: a
 * routine and a program outside come here with the service-role client, where
 * row-level security does not apply.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import type { AgendaItem } from './calendar';
import {
  ENTRY_COLUMNS,
  entryOf,
  itemsWithin,
  type CalendarEntry,
  type EntryRow,
} from './entry-shape';

/** More rows than this in one span is a feed, not a calendar. */
const ROWS_MAX = 1000;
const DAY_MS = 86_400_000;

const table = (supabase: AnySupabaseClient) =>
  fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES);

/**
 * The rows that can touch a span: what starts in it, what began before and
 * still runs, and everything that repeats. Null when they could not be read.
 */
export async function entryRowsTouching(
  supabase: AnySupabaseClient,
  userId: string,
  from: Date,
  until: Date
): Promise<EntryRow[] | null> {
  // A whole day is stored at midnight somewhere on earth, hence the day's grace.
  const early = new Date(from.getTime() - DAY_MS).toISOString();
  const late = new Date(until.getTime() + DAY_MS).toISOString();
  const mine = () => table(supabase).select(ENTRY_COLUMNS).eq('user_id', userId);
  try {
    const reads = await Promise.all([
      mine()
        .gte('starts_at', early)
        .lte('starts_at', late)
        .order('starts_at', { ascending: true })
        .limit(ROWS_MAX),
      mine()
        .gte('ends_at', early)
        .lte('starts_at', early)
        .order('starts_at', { ascending: true })
        .limit(ROWS_MAX),
      // Every rule starts with FREQ=, so this is the ones that repeat.
      mine()
        .gte('repeat_rule', 'FREQ=')
        .lte('starts_at', late)
        .order('starts_at', { ascending: true })
        .limit(ROWS_MAX),
    ]);
    if (reads.some(r => r.error)) {
      return null;
    }
    const rows = new Map<string, EntryRow>();
    for (const r of reads) {
      for (const row of (r.data ?? []) as EntryRow[]) {
        rows.set(row.id, row);
      }
    }
    return [...rows.values()];
  } catch {
    return null;
  }
}

/** The person's own entries in a span, one item for each time one happens. */
export async function readOwnItems(
  supabase: AnySupabaseClient,
  userId: string,
  from: Date,
  until: Date,
  zone: string | null
): Promise<AgendaItem[] | null> {
  const rows = await entryRowsTouching(supabase, userId, from, until);
  return rows && rows.flatMap(row => itemsWithin(row, from, until, zone));
}

/** One of the person's own rows; null when there is none, 'failed' when it could not be read. */
export async function findEntryRow(
  supabase: AnySupabaseClient,
  userId: string,
  id: string
): Promise<EntryRow | null | 'failed'> {
  const { data, error } = await table(supabase)
    .select(ENTRY_COLUMNS)
    .eq('id', id)
    .eq('user_id', userId)
    .limit(1);
  if (error) {
    return error.code === '22P02' ? null : 'failed';
  }
  return ((data ?? []) as EntryRow[])[0] ?? null;
}

export async function readEntry(
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  zone: string | null
): Promise<CalendarEntry | null> {
  const row = await findEntryRow(supabase, userId, id);
  return row && row !== 'failed' ? entryOf(row, zone) : null;
}
