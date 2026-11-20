/**
 * What already holds a person's time, as plain stretches: their own calendar
 * entries, the bookings they made or received, the events they host or go
 * to, and the calendars they linked. This is what a free time is computed
 * against, so someone is never offered an hour the provider's phone already
 * shows as taken.
 *
 * Only the stretches leave here, never what they are: a stranger looking for
 * a time learns "not 10:00", not "dentist".
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import type { Busy } from '@/domain/scheduling/free';
import { readAgendaBetween, type AgendaItem } from '@/services/planner/calendar';

/** An entry with a start and no stated end holds this long. */
const DEFAULT_HOLD_MS = 60 * 60_000;

/** The agenda items that hold time: not a task falling due, not a whole-day note. Pure. */
export function busyFromAgenda(items: readonly AgendaItem[]): Busy[] {
  return items.flatMap(i => {
    if (i.source === 'task' || i.source === 'reminder' || i.allDay || i.start.length === 10) {
      return [];
    }
    const start = Date.parse(i.start);
    const end = i.end ? Date.parse(i.end) : start + DEFAULT_HOLD_MS;
    return Number.isFinite(start) && Number.isFinite(end) && end > start ? [{ start, end }] : [];
  });
}

/** A person's taken time between two instants. Never throws: unknown is treated as free. */
export async function busyForUser(userId: string, from: Date, until: Date): Promise<Busy[]> {
  try {
    const agenda = await readAgendaBetween(
      getAdminClient() as unknown as AnySupabaseClient,
      userId,
      from,
      until
    );
    return busyFromAgenda(agenda.items);
  } catch {
    return [];
  }
}

/**
 * The taken time of whoever provides a listing. A person's whole calendar
 * counts; an actor with no person behind it (a group) has only the bookings
 * made with it.
 */
export async function busyForProvider(
  providerActorId: string,
  from: Date,
  until: Date
): Promise<Busy[]> {
  const admin = getAdminClient();
  const { data: actor } = await admin
    .from(DATABASE_TABLES.ACTORS)
    .select('user_id')
    .eq('id', providerActorId)
    .maybeSingle();
  const userId = (actor as { user_id?: string | null } | null)?.user_id;
  if (userId) {
    return busyForUser(userId, from, until);
  }
  const { data } = await admin
    .from(DATABASE_TABLES.BOOKINGS)
    .select('starts_at, ends_at')
    .eq('provider_actor_id', providerActorId)
    .in('status', ['pending', 'confirmed', 'in_progress'])
    .lt('starts_at', until.toISOString())
    .gte('ends_at', from.toISOString())
    .limit(200);
  return ((data ?? []) as Array<{ starts_at: string; ends_at: string }>).map(b => ({
    start: Date.parse(b.starts_at),
    end: Date.parse(b.ends_at),
  }));
}
