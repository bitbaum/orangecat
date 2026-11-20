/**
 * Moving an entry in a person's own calendar (the calendar_move hand).
 * Beside calendar.ts, which holds adding, removing and the agenda.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { parseWhen, whenText } from './calendar';
import type { PlannerOutcome } from './tasks';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Move an own entry to a new time, keeping how long it lasts unless a new end
 * or length is given. "Reschedule to 7pm" had no hand to do it: the Cat in
 * Messages answered "Done" and nothing moved (owner, 2026-11-16). An id that
 * is not this person's entry moves nothing.
 */
export async function moveCalendarEntry(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: { zone?: string | null } = {}
): Promise<PlannerOutcome> {
  const id = typeof params.entry_id === 'string' ? params.entry_id.trim() : '';
  if (!UUID.test(id)) {
    return {
      success: false,
      error:
        'An entry is moved by the entry_id the calendar shows beside it. Read the calendar first.',
    };
  }
  const zone = opts.zone ?? null;
  const startsAt = parseWhen(params.start, zone);
  if (!startsAt) {
    return {
      success: false,
      error:
        'Moving an entry needs "start": the new date and time such as 2026-11-16T19:00, in their time.',
    };
  }
  const { data: current, error: readError } = await fromTable(
    supabase,
    DATABASE_TABLES.CALENDAR_ENTRIES
  )
    .select('id, title, starts_at, ends_at')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  const row = current as { title: string; starts_at: string; ends_at: string | null } | null;
  if (readError || !row) {
    return { success: false, error: 'No such entry in your calendar.' };
  }
  const minutes = Math.round(Number(params.minutes));
  const kept =
    row.ends_at && Date.parse(row.ends_at) > Date.parse(row.starts_at)
      ? Date.parse(row.ends_at) - Date.parse(row.starts_at)
      : null;
  const endsAt =
    parseWhen(params.end, zone) ??
    (Number.isFinite(minutes) && minutes >= 5 && minutes <= 24 * 60
      ? new Date(Date.parse(startsAt) + minutes * 60_000).toISOString()
      : kept !== null
        ? new Date(Date.parse(startsAt) + kept).toISOString()
        : null);
  if (endsAt && endsAt < startsAt) {
    return { success: false, error: 'It cannot end before it starts.' };
  }
  const allDay =
    typeof params.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.start.trim());
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES)
    .update({ starts_at: startsAt, ends_at: endsAt, all_day: allDay })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id, starts_at')
    .maybeSingle();
  if (error || !data) {
    return { success: false, error: 'That entry could not be moved just now.' };
  }
  return {
    success: true,
    data: {
      entry_id: id,
      starts_at: startsAt,
      ends_at: endsAt,
      displayMessage: `Moved "${row.title}" to ${whenText(startsAt, allDay, zone)} [entry_id: ${id}]`,
    },
  };
}
