/**
 * "Has anything changed?" answered without reading the answer itself.
 *
 * A panel asks for the agenda all day long. The marker is a short hash over
 * the ids, change times and states of what the answer would hold, so an
 * unchanged agenda costs a few narrow reads of the person's own rows and no
 * call to any calendar outside.
 */
import { createHash } from 'node:crypto';
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { todoStamps } from '@/services/planner/todo-read';

/** The newest changes are what a change shows up in; the count tells when one went. */
const ENTRIES_LOOKED_AT = 100;
/** Calendars outside, bookings and events do not tell us when they change. They are read again this often. */
const LOOK_AGAIN_MS = 30 * 60_000;

/** Pure. */
export const markerOf = (parts: unknown): string =>
  `m1.${createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16)}`;

async function entryStamps(db: AnySupabaseClient, userId: string): Promise<unknown> {
  const { data, count, error } = await fromTable(db, DATABASE_TABLES.CALENDAR_ENTRIES)
    .select('id, updated_at', { count: 'exact' })
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(ENTRIES_LOOKED_AT);
  // Not known is never "nothing changed".
  return error ? Date.now() : [count, data];
}

async function waitingStamps(db: AnySupabaseClient, userId: string, now: Date): Promise<unknown> {
  const { data, error } = await fromTable(db, DATABASE_TABLES.CAT_PENDING_ACTIONS)
    .select('id')
    .eq('user_id', userId)
    .eq('status', STATUS.CAT_PENDING_ACTIONS.PENDING)
    .gt('expires_at', now.toISOString())
    .order('created_at', { ascending: false })
    .limit(200);
  return error ? Date.now() : data;
}

export interface MarkerScope {
  now: Date;
  zone: string;
  /** What was asked for: another question never has the same marker. */
  asked: unknown;
  todos?: 'open' | 'done';
  entries?: boolean;
  waiting?: boolean;
}

export async function plannerMarker(
  db: AnySupabaseClient,
  userId: string,
  { now, zone, asked, todos, entries, waiting }: MarkerScope
): Promise<string> {
  const read = await Promise.all([
    todos ? todoStamps(db, userId, { zone, now, state: todos }) : null,
    entries ? entryStamps(db, userId) : null,
    waiting ? waitingStamps(db, userId, now) : null,
  ]);
  return markerOf([
    zone,
    asked,
    entries ? Math.floor(now.getTime() / LOOK_AGAIN_MS) : null,
    ...read,
  ]);
}
