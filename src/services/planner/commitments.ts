/**
 * What a person is committed to elsewhere in OrangeCat, as agenda items:
 * the bookings they made or received, and the events they host or signed up
 * for. Until this, a confirmed booking lived only on the bookings page: the
 * calendar, "what's my day?" and the phone's subscribed feed all showed a
 * free hour where someone was coming.
 *
 * Read with the service-role client and an explicit owner on every query: an
 * agenda is also read for a bot's routine, where no session exists for
 * row-level security to check.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import { getAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';
import type { AgendaItem } from './calendar';

const ROWS_MAX = 100;
/** A booking that still holds its time: asked for, agreed, or under way. */
const HOLDING = ['pending', 'confirmed', 'in_progress'] as const;
/** An event that is still happening as planned. */
const EVENT_ON = ['published', 'open', 'full', 'ongoing'] as const;
/** A place on the list that still counts. */
const ATTENDING = ['registered', 'attended'] as const;

interface BookingRow {
  id: string;
  bookable_type: 'service' | 'asset';
  bookable_id: string;
  provider_actor_id: string;
  customer_user_id: string | null;
  starts_at: string;
  ends_at: string;
  status: string;
}

interface EventRow {
  id: string;
  title: string;
  start_date: string;
  end_date: string | null;
  is_all_day: boolean | null;
  venue_name: string | null;
  venue_city: string | null;
  is_online: boolean | null;
}

/** "Haircut (to confirm)": a request nobody has agreed to yet says so. Pure. */
export function bookingTitle(what: string, status: string, mine: boolean): string {
  const name = what || 'Booking';
  if (status !== 'pending') {
    return name;
  }
  return mine ? `${name} (requested)` : `${name} (to confirm)`;
}

/** "Volkshaus, Zürich", "Online", or nothing. Pure. */
export function eventPlace(e: Pick<EventRow, 'venue_name' | 'venue_city' | 'is_online'>) {
  const place = [e.venue_name, e.venue_city].filter(Boolean).join(', ');
  return place || (e.is_online ? 'Online' : null);
}

async function bookingItems(userId: string, from: string, until: string): Promise<AgendaItem[]> {
  const admin = getAdminClient();
  const { data: actors } = await admin
    .from(DATABASE_TABLES.ACTORS)
    .select('id')
    .eq('user_id', userId);
  const actorIds = ((actors ?? []) as Array<{ id: string }>).map(a => a.id);
  const party =
    actorIds.length > 0
      ? `customer_user_id.eq.${userId},provider_actor_id.in.(${actorIds.join(',')})`
      : `customer_user_id.eq.${userId}`;
  const { data } = await admin
    .from(DATABASE_TABLES.BOOKINGS)
    .select(
      'id, bookable_type, bookable_id, provider_actor_id, customer_user_id, starts_at, ends_at, status'
    )
    .or(party)
    .in('status', [...HOLDING])
    .lt('starts_at', until)
    .gte('ends_at', from)
    .order('starts_at', { ascending: true })
    .limit(ROWS_MAX);
  const rows = (data ?? []) as unknown as BookingRow[];
  if (rows.length === 0) {
    return [];
  }
  // What was booked, by name: one read per kind, never one per booking.
  const titles = new Map<string, string>();
  await Promise.all(
    (['service', 'asset'] as const).map(async kind => {
      const ids = [...new Set(rows.filter(r => r.bookable_type === kind).map(r => r.bookable_id))];
      if (ids.length === 0) {
        return;
      }
      const { data: named } = await fromTable(admin, ENTITY_REGISTRY[kind].tableName)
        .select('id, title')
        .in('id', ids);
      for (const n of (named ?? []) as unknown as Array<{ id: string; title: string }>) {
        titles.set(`${kind}:${n.id}`, n.title);
      }
    })
  );
  return rows.map(r => ({
    source: 'booking' as const,
    title: bookingTitle(
      titles.get(`${r.bookable_type}:${r.bookable_id}`) ?? '',
      r.status,
      r.customer_user_id === userId
    ),
    start: r.starts_at,
    end: r.ends_at,
    allDay: false,
    href: ROUTES.DASHBOARD.BOOKINGS_VIEW(r.id),
  }));
}

async function eventItems(userId: string, from: string, until: string): Promise<AgendaItem[]> {
  const admin = getAdminClient();
  const columns = 'id, title, start_date, end_date, is_all_day, venue_name, venue_city, is_online';
  const { data: places } = await admin
    .from(DATABASE_TABLES.EVENT_ATTENDEES)
    .select('event_id')
    .eq('user_id', userId)
    .in('status', [...ATTENDING])
    .limit(ROWS_MAX);
  const going = ((places ?? []) as Array<{ event_id: string }>).map(p => p.event_id);
  const table = () =>
    fromTable(admin, ENTITY_REGISTRY.event.tableName)
      .select(columns)
      .in('status', [...EVENT_ON])
      .lt('start_date', until)
      // An event with no stated end is looked for by its start: a day back
      // covers one that began last night and is still on.
      .gte('start_date', new Date(Date.parse(from) - 86_400_000).toISOString())
      .order('start_date', { ascending: true })
      .limit(ROWS_MAX);
  const [hosted, attending] = await Promise.all([
    table().eq('user_id', userId),
    going.length > 0 ? table().in('id', going) : Promise.resolve({ data: [] }),
  ]);
  const seen = new Set<string>();
  const rows = [
    ...((hosted.data ?? []) as unknown as EventRow[]),
    ...((attending.data ?? []) as unknown as EventRow[]),
  ].filter(e => {
    if (seen.has(e.id) || Date.parse(e.end_date ?? e.start_date) < Date.parse(from) - 86_400_000) {
      return false;
    }
    seen.add(e.id);
    return true;
  });
  return rows.map(e => ({
    source: 'event' as const,
    title: e.title,
    start: e.is_all_day ? e.start_date.slice(0, 10) : e.start_date,
    // For a whole day, its last day, when it is not the first.
    end:
      e.is_all_day && (e.end_date ?? '').slice(0, 10) <= e.start_date.slice(0, 10)
        ? null
        : e.is_all_day
          ? (e.end_date ?? '').slice(0, 10)
          : e.end_date,
    allDay: e.is_all_day === true,
    location: eventPlace(e),
    href: ROUTES.EVENTS.VIEW(e.id),
  }));
}

/** Bookings and events between two instants. Never throws: a calendar without them still opens. */
export async function readCommitments(
  userId: string,
  from: Date,
  until: Date
): Promise<AgendaItem[]> {
  const [bookings, events] = await Promise.all(
    [bookingItems, eventItems].map(read =>
      read(userId, from.toISOString(), until.toISOString()).catch(error => {
        logger.warn('calendar commitments not read', { error }, 'PlannerCommitments');
        return [] as AgendaItem[];
      })
    )
  );
  return [...bookings, ...events];
}
