/**
 * What has a time and is close: an event this person hosts, an event they
 * hold a ticket for, and a confirmed booking on either side.
 *
 * The key carries the start: when a date moves, the reminder for the new date
 * is a new one.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import {
  NEEDS_YOU_COPY,
  NEEDS_YOU_GROUP,
  NEEDS_YOU_PER_KIND,
  NEEDS_YOU_TIMES,
} from '@/config/needs-you';
import { ROUTES } from '@/config/routes';
import { isValidTimeZone } from '@/utils/timezone';
import { fromTable } from '@/lib/supabase/untyped';
import { rowsOf, type FeedContext, type NeedsYouItem } from '../types';
import { whenWords } from '../when';
import { namesOf } from './money';

/** An event that still takes place. */
const EVENT_ON = [
  STATUS.EVENTS.PUBLISHED,
  STATUS.EVENTS.OPEN,
  STATUS.EVENTS.FULL,
  STATUS.EVENTS.ONGOING,
];

interface EventRow {
  id: string;
  title: string;
  start_date: string;
  timezone: string | null;
  current_attendees: number | null;
  user_id: string | null;
}

const EVENT_COLUMNS = 'id, title, start_date, timezone, current_attendees, user_id';

const windowOf = (ctx: FeedContext) => ({
  from: ctx.now.toISOString(),
  until: new Date(ctx.now.getTime() + NEEDS_YOU_TIMES.soonAheadMs).toISOString(),
});

/** When the item came onto the list: the start, less how far ahead the list looks. */
const sinceOf = (startsAt: string): string =>
  new Date(new Date(startsAt).getTime() - NEEDS_YOU_TIMES.soonAheadMs).toISOString();

/** An event reads in its own zone: 22:00 at the venue is 22:00 for everybody. */
const zoneOfEvent = (event: EventRow, ctx: FeedContext): string =>
  isValidTimeZone(event.timezone) && event.timezone !== 'UTC' ? event.timezone : ctx.zone;

/** An event this person hosts starts within two days. */
export async function hostedEvents(ctx: FeedContext): Promise<NeedsYouItem[]> {
  const { from, until } = windowOf(ctx);
  const rows = await rowsOf<EventRow>(
    fromTable(ctx.db, ENTITY_REGISTRY.event.tableName)
      .select(EVENT_COLUMNS)
      .eq('user_id', ctx.userId)
      .in('status', EVENT_ON)
      .gte('start_date', from)
      .lte('start_date', until)
      .order('start_date', { ascending: true })
      .limit(NEEDS_YOU_PER_KIND)
  );
  return rows.map(row => ({
    key: `event:${row.id}:${row.start_date}`,
    kind: 'event' as const,
    group: NEEDS_YOU_GROUP.event,
    text: NEEDS_YOU_COPY.eventHost(
      row.title,
      whenWords(row.start_date, zoneOfEvent(row, ctx), ctx.now)
    ),
    detail: NEEDS_YOU_COPY.eventHostDetail(Number(row.current_attendees ?? 0)),
    since: sinceOf(row.start_date),
    at: row.start_date,
    action: { label: NEEDS_YOU_COPY.act.doorList, href: ROUTES.EVENTS.VIEW(row.id) },
  }));
}

interface TicketRow {
  id: string;
  event_id: string;
}

/** Tickets looked at: the newest ones are the ones still ahead. */
const TICKETS_READ = 100;

/** An event this person holds a ticket for starts within two days. */
export async function heldTickets(ctx: FeedContext): Promise<NeedsYouItem[]> {
  const tickets = await rowsOf<TicketRow>(
    fromTable(ctx.db, DATABASE_TABLES.EVENT_ATTENDEES)
      .select('id, event_id')
      .eq('user_id', ctx.userId)
      .eq('status', 'registered')
      .order('registered_at', { ascending: false })
      .limit(TICKETS_READ)
  );
  if (tickets.length === 0) {
    return [];
  }
  const { from, until } = windowOf(ctx);
  const events = await rowsOf<EventRow>(
    fromTable(ctx.db, ENTITY_REGISTRY.event.tableName)
      .select(EVENT_COLUMNS)
      .in('id', [...new Set(tickets.map(t => t.event_id))])
      .in('status', EVENT_ON)
      .gte('start_date', from)
      .lte('start_date', until)
      .order('start_date', { ascending: true })
      .limit(NEEDS_YOU_PER_KIND)
  );
  return (
    events
      // The host's own ticket is already on the list as their event.
      .filter(event => event.user_id !== ctx.userId)
      .map(event => ({
        key: `ticket:${event.id}:${event.start_date}`,
        kind: 'ticket' as const,
        group: NEEDS_YOU_GROUP.ticket,
        text: NEEDS_YOU_COPY.ticket(
          event.title,
          whenWords(event.start_date, zoneOfEvent(event, ctx), ctx.now)
        ),
        detail: NEEDS_YOU_COPY.ticketDetail,
        since: sinceOf(event.start_date),
        at: event.start_date,
        action: { label: NEEDS_YOU_COPY.act.ticket, href: ROUTES.EVENTS.VIEW(event.id) },
      }))
  );
}

interface BookingRow {
  id: string;
  provider_actor_id: string;
  customer_user_id: string | null;
  starts_at: string;
}

const BOOKING_COLUMNS = 'id, provider_actor_id, customer_user_id, starts_at';

/** A confirmed booking, as the one booked or the one who booked, starts within two days. */
export async function comingBookings(ctx: FeedContext): Promise<NeedsYouItem[]> {
  const { from, until } = windowOf(ctx);
  const confirmed = () =>
    fromTable(ctx.db, DATABASE_TABLES.BOOKINGS)
      .select(BOOKING_COLUMNS)
      .eq('status', STATUS.BOOKINGS.CONFIRMED)
      .gte('starts_at', from)
      .lte('starts_at', until)
      .order('starts_at', { ascending: true })
      .limit(NEEDS_YOU_PER_KIND);
  const [asProvider, asCustomer] = await Promise.all([
    ctx.actorIds.length > 0
      ? rowsOf<BookingRow>(confirmed().in('provider_actor_id', ctx.actorIds))
      : Promise.resolve<BookingRow[]>([]),
    rowsOf<BookingRow>(confirmed().eq('customer_user_id', ctx.userId)),
  ]);
  const mine = new Set(ctx.actorIds);
  // A booking with oneself is one booking, not two.
  const rows = [
    ...new Map([...asProvider, ...asCustomer].map(row => [row.id, row] as const)).values(),
  ];
  if (rows.length === 0) {
    return [];
  }
  // The other side: the customer by their account, the provider by their actor.
  const providerActors = rows
    .filter(r => !mine.has(r.provider_actor_id))
    .map(r => r.provider_actor_id);
  const actorUsers =
    providerActors.length > 0
      ? await rowsOf<{ id: string; user_id: string | null }>(
          fromTable(ctx.db, DATABASE_TABLES.ACTORS).select('id, user_id').in('id', providerActors)
        )
      : [];
  const userOfActor = new Map(actorUsers.map(a => [a.id, a.user_id]));
  const otherOf = (row: BookingRow): string | null =>
    mine.has(row.provider_actor_id)
      ? row.customer_user_id
      : (userOfActor.get(row.provider_actor_id) ?? null);
  const names = await namesOf(
    ctx,
    rows.flatMap(r => {
      const other = otherOf(r);
      return other ? [other] : [];
    })
  );
  return rows
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .map(row => {
      const other = otherOf(row);
      return {
        key: `booking:${row.id}:${row.starts_at}`,
        kind: 'booking' as const,
        group: NEEDS_YOU_GROUP.booking,
        text: NEEDS_YOU_COPY.booking(
          other ? (names.get(other) ?? null) : null,
          whenWords(row.starts_at, ctx.zone, ctx.now)
        ),
        since: sinceOf(row.starts_at),
        at: row.starts_at,
        action: { label: NEEDS_YOU_COPY.act.booking, href: ROUTES.DASHBOARD.BOOKINGS_VIEW(row.id) },
      };
    });
}
