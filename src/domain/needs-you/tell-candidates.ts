/**
 * Who the timer looks at: the people for whom something may have come due.
 *
 * A wide net, on purpose cheap: a handful of queries for everybody, by time
 * window only. Whether anything is really due for a person is decided by the
 * list itself (./read.ts) and `dueStep`; this only keeps the run from reading
 * the list of every account every ten minutes.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { NEEDS_YOU_BEFORE, NEEDS_YOU_TELL, type NeedsYouKind } from '@/config/needs-you';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';
import { rowsOf } from './types';

/** Rows read per source in one run. */
const READ = 500;
/** How long after its last step an item is still looked at (a late run still finds it). */
const SLACK_MS = 24 * 60 * 60 * 1000;

/** From when to when an item of this kind can have a step due. */
function windowOf(kind: NeedsYouKind, now: Date, startedAt: Date): { from: string; to: string } {
  const plan = NEEDS_YOU_TELL[kind];
  const last = plan?.again?.afterMs ?? plan?.first.afterMs ?? 0;
  const from = Math.max(startedAt.getTime(), now.getTime() - last - SLACK_MS);
  const to = now.getTime() - (plan?.first.afterMs ?? 0);
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}

type Source = (db: AnySupabaseClient, now: Date, startedAt: Date) => Promise<string[]>;

const claimSellers: Source = async (db, now, startedAt) => {
  const { from, to } = windowOf('claim', now, startedAt);
  const rows = await rowsOf<{ seller_id: string | null }>(
    fromTable(db, DATABASE_TABLES.PAYMENT_INTENTS)
      .select('seller_id')
      .eq('status', STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED)
      .gte('created_at', from)
      .lte('created_at', to)
      .limit(READ)
  );
  return rows.flatMap(r => (r.seller_id ? [r.seller_id] : []));
};

const orderSellers: Source = async (db, now, startedAt) => {
  const { from, to } = windowOf('order', now, startedAt);
  const rows = await rowsOf<{ seller_id: string | null }>(
    fromTable(db, DATABASE_TABLES.ORDERS)
      .select('seller_id')
      .eq('status', STATUS.ORDERS.PAID)
      .is('booking_id', null)
      .gte('created_at', from)
      .lte('created_at', to)
      .limit(READ)
  );
  return rows.flatMap(r => (r.seller_id ? [r.seller_id] : []));
};

async function usersOfActors(db: AnySupabaseClient, actorIds: string[]): Promise<string[]> {
  const unique = [...new Set(actorIds)];
  if (unique.length === 0) {
    return [];
  }
  const rows = await rowsOf<{ user_id: string | null }>(
    fromTable(db, DATABASE_TABLES.ACTORS).select('user_id').in('id', unique)
  );
  return rows.flatMap(r => (r.user_id ? [r.user_id] : []));
}

const askedProviders: Source = async (db, now, startedAt) => {
  const { from, to } = windowOf('booking_request', now, startedAt);
  const rows = await rowsOf<{ provider_actor_id: string }>(
    fromTable(db, DATABASE_TABLES.BOOKINGS)
      .select('provider_actor_id')
      .eq('status', STATUS.BOOKINGS.PENDING)
      .gte('created_at', from)
      .lte('created_at', to)
      .gte('starts_at', now.toISOString())
      .limit(READ)
  );
  return usersOfActors(
    db,
    rows.map(r => r.provider_actor_id)
  );
};

const writtenTo: Source = async (db, now, startedAt) => {
  const { from, to } = windowOf('message', now, startedAt);
  const conversations = await rowsOf<{ id: string; last_message_sender_id: string | null }>(
    fromTable(db, DATABASE_TABLES.CONVERSATIONS)
      .select('id, last_message_sender_id')
      .eq('is_group', false)
      .gte('last_message_at', from)
      .lte('last_message_at', to)
      .limit(READ)
  );
  if (conversations.length === 0) {
    return [];
  }
  const senderOf = new Map(conversations.map(c => [c.id, c.last_message_sender_id]));
  const seats = await rowsOf<{ conversation_id: string; user_id: string }>(
    fromTable(db, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
      .select('conversation_id, user_id')
      .in('conversation_id', [...senderOf.keys()])
      .eq('is_active', true)
      .eq('muted', false)
  );
  return seats.filter(s => senderOf.get(s.conversation_id) !== s.user_id).map(s => s.user_id);
};

/** Hosts and ticket holders of events, and both sides of bookings, that start within a day. */
const withADateAhead: Source = async (db, now) => {
  const from = now.toISOString();
  const to = new Date(now.getTime() + NEEDS_YOU_BEFORE.dayMs).toISOString();
  const [events, bookings] = await Promise.all([
    rowsOf<{ id: string; user_id: string | null }>(
      fromTable(db, ENTITY_REGISTRY.event.tableName)
        .select('id, user_id')
        .in('status', [
          STATUS.EVENTS.PUBLISHED,
          STATUS.EVENTS.OPEN,
          STATUS.EVENTS.FULL,
          STATUS.EVENTS.ONGOING,
        ])
        .gte('start_date', from)
        .lte('start_date', to)
        .limit(READ)
    ),
    rowsOf<{ provider_actor_id: string; customer_user_id: string | null }>(
      fromTable(db, DATABASE_TABLES.BOOKINGS)
        .select('provider_actor_id, customer_user_id')
        .eq('status', STATUS.BOOKINGS.CONFIRMED)
        .gte('starts_at', from)
        .lte('starts_at', to)
        .limit(READ)
    ),
  ]);
  const [guests, providers] = await Promise.all([
    events.length > 0
      ? rowsOf<{ user_id: string | null }>(
          fromTable(db, DATABASE_TABLES.EVENT_ATTENDEES)
            .select('user_id')
            .in(
              'event_id',
              events.map(e => e.id)
            )
            .eq('status', 'registered')
            // A guest without an account has no inbox here, and is never written to.
            .not('user_id', 'is', null)
            .limit(READ * 4)
        )
      : Promise.resolve<Array<{ user_id: string | null }>>([]),
    usersOfActors(
      db,
      bookings.map(b => b.provider_actor_id)
    ),
  ]);
  return [
    ...events.flatMap(e => (e.user_id ? [e.user_id] : [])),
    ...guests.flatMap(g => (g.user_id ? [g.user_id] : [])),
    ...bookings.flatMap(b => (b.customer_user_id ? [b.customer_user_id] : [])),
    ...providers,
  ];
};

const SOURCES: ReadonlyArray<{ name: string; run: Source }> = [
  { name: 'claims', run: claimSellers },
  { name: 'orders', run: orderSellers },
  { name: 'booking requests', run: askedProviders },
  { name: 'messages', run: writtenTo },
  { name: 'dates', run: withADateAhead },
];

async function gather(
  sources: ReadonlyArray<{ name: string; run: Source }>,
  db: AnySupabaseClient,
  now: Date,
  startedAt: Date,
  max: number
): Promise<string[]> {
  const found = await Promise.all(
    sources.map(source =>
      source.run(db, now, startedAt).catch((error: unknown): string[] => {
        logger.warn(
          'a source of people to tell could not be read',
          { source: source.name, error: error instanceof Error ? error.message : error },
          'NeedsYouTell'
        );
        return [];
      })
    )
  );
  return [...new Set(found.flat())].slice(0, max);
}

/** The people somebody is waiting for (no dates ahead), for the morning message. */
export function peopleWaitedFor(
  db: AnySupabaseClient,
  now: Date,
  startedAt: Date,
  max: number
): Promise<string[]> {
  return gather(
    SOURCES.filter(source => source.name !== 'dates'),
    db,
    now,
    startedAt,
    max
  );
}

/**
 * The people to look at in this run, money first, at most `max`. A source that
 * cannot be read is skipped and logged; the others still run.
 */
export function peopleToLookAt(
  db: AnySupabaseClient,
  now: Date,
  startedAt: Date,
  max: number
): Promise<string[]> {
  return gather(SOURCES, db, now, startedAt, max);
}
