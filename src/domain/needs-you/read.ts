/**
 * What waits for one person: the ONE list.
 *
 * Home, the Cat's "today" lines, the morning message, the number on the bell
 * and the emails all read this function, so a thing that needs a person is
 * said the same way everywhere and is gone everywhere once it is settled.
 *
 * Every row comes from data already stored. Nothing here asks a model, and
 * nothing here writes: reading the list twice changes nothing.
 *
 * `db` is the server's own client, because the list crosses tables a person's
 * session may not read (what was told, what a source said) and because the
 * scheduled job reads it for many people. Every query below names the person.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import {
  NEEDS_YOU_BELL_KINDS,
  NEEDS_YOU_GROUP,
  NEEDS_YOU_KINDS,
  NEEDS_YOU_MAX,
  NEEDS_YOU_OFFERS_SHOWN,
  type NeedsYouKind,
} from '@/config/needs-you';
import { getUserActorIds } from '@/domain/actors';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { FALLBACK_ZONE, plannerZone } from '@/services/planner/zone';
import { logger } from '@/utils/logger';
import { isValidTimeZone } from '@/utils/timezone';
import { claims, unsentOrders } from './feeders/money';
import { offers } from './feeders/offers';
import { changedSources, questions, staleDrafts, untoldMatches } from './feeders/own';
import { bookingRequests, unreadMessages } from './feeders/people';
import { comingBookings, heldTickets, hostedEvents } from './feeders/soon';
import { tellingStartedAt } from './start';
import { rowsOf, type FeedContext, type Feeder, type NeedsYouItem } from './types';

const OFFER_KINDS: NeedsYouKind[] = NEEDS_YOU_KINDS.filter(k => NEEDS_YOU_GROUP[k] === 'offer');

/** Each source, and the kinds it can return (so a caller can ask for only some). */
const FEEDERS: ReadonlyArray<{ name: string; kinds: readonly NeedsYouKind[]; run: Feeder }> = [
  { name: 'claims', kinds: ['claim'], run: claims },
  { name: 'orders', kinds: ['order'], run: unsentOrders },
  { name: 'booking requests', kinds: ['booking_request'], run: bookingRequests },
  { name: 'messages', kinds: ['message'], run: unreadMessages },
  { name: 'questions', kinds: ['question'], run: questions },
  { name: 'events', kinds: ['event'], run: hostedEvents },
  { name: 'tickets', kinds: ['ticket'], run: heldTickets },
  { name: 'bookings', kinds: ['booking'], run: comingBookings },
  { name: 'sources', kinds: ['source'], run: changedSources },
  { name: 'matches', kinds: ['match'], run: untoldMatches },
  { name: 'drafts', kinds: ['draft'], run: staleDrafts },
  { name: 'offers', kinds: OFFER_KINDS, run: offers },
];

export interface NeedsYouOptions {
  now?: Date;
  /** Only these kinds: the sources of the others are not read at all. */
  kinds?: readonly NeedsYouKind[];
  /** The clock to word times in, when the caller knows the person's. */
  zone?: string | null;
}

const rankOf = (kind: NeedsYouKind): number => NEEDS_YOU_KINDS.indexOf(kind);

/** Most pressing first: by kind, then the soonest for what has a time, the longest waiting for the rest. */
export function sortNeedsYou(items: NeedsYouItem[]): NeedsYouItem[] {
  return [...items].sort((a, b) => {
    const byKind = rankOf(a.kind) - rankOf(b.kind);
    if (byKind !== 0) {
      return byKind;
    }
    return (a.at ?? a.since).localeCompare(b.at ?? b.since);
  });
}

/** The first few offers only: the rest wait until these are taken up. */
function fewOffers(items: NeedsYouItem[]): NeedsYouItem[] {
  let shown = 0;
  return items.filter(item => {
    if (item.group !== 'offer') {
      return true;
    }
    shown += 1;
    return shown <= NEEDS_YOU_OFFERS_SHOWN;
  });
}

/**
 * Everything that waits for `userId`, most pressing first. A source that
 * cannot be read is left out and logged: the rest of the list still stands.
 */
export async function needsYou(
  db: AnySupabaseClient,
  userId: string,
  options: NeedsYouOptions = {}
): Promise<NeedsYouItem[]> {
  const now = options.now ?? new Date();
  const wanted = options.kinds ? new Set<NeedsYouKind>(options.kinds) : null;
  const feeders = FEEDERS.filter(f => !wanted || f.kinds.some(k => wanted.has(k)));
  if (feeders.length === 0) {
    return [];
  }
  const [actorIds, zone, startedAt] = await Promise.all([
    getUserActorIds(db, userId),
    isValidTimeZone(options.zone)
      ? Promise.resolve<string | null>(options.zone)
      : plannerZone(db, userId, null).catch((): null => null),
    tellingStartedAt(db).catch((): null => null),
  ]);
  const ctx: FeedContext = {
    db,
    userId,
    actorIds,
    now,
    zone: zone ?? FALLBACK_ZONE,
    startedAt,
  };
  const found = await Promise.all(
    feeders.map(feeder =>
      feeder.run(ctx).catch((error: unknown): NeedsYouItem[] => {
        logger.warn(
          'a source of the needs-you list could not be read',
          { source: feeder.name, userId, error: error instanceof Error ? error.message : error },
          'NeedsYou'
        );
        return [];
      })
    )
  );
  const items = found.flat().filter(item => !wanted || wanted.has(item.kind));
  return fewOffers(sortNeedsYou(items)).slice(0, NEEDS_YOU_MAX);
}

interface UnreadRow {
  type: string | null;
  metadata: Record<string, unknown> | null;
}

/** Unread rows looked at when working out what the bell already counts. */
const UNREAD_READ = 200;

/**
 * How many of these the bell should add to its number: money or a buyer is
 * waiting, and no unread row in the bell already stands for it. A claim rings
 * the bell when it is made; once that row is read the claim still waits, and
 * this is what keeps it counted until it is answered.
 */
export async function countForBell(
  db: AnySupabaseClient,
  userId: string,
  items: readonly NeedsYouItem[]
): Promise<number> {
  const counted = items.filter(item => NEEDS_YOU_BELL_KINDS.has(item.kind));
  if (counted.length === 0) {
    return 0;
  }
  const unread = await rowsOf<UnreadRow>(
    fromTable(db, DATABASE_TABLES.NOTIFICATIONS)
      .select('type, metadata')
      .eq('user_id', userId)
      .eq('is_read', false)
      .order('created_at', { ascending: false })
      .limit(UNREAD_READ)
  ).catch((): UnreadRow[] => []);
  const rung = new Set<string>();
  for (const row of unread) {
    const meta = row.metadata ?? {};
    if (typeof meta.needs_key === 'string') {
      rung.add(meta.needs_key);
    }
    if (typeof meta.paymentIntentId === 'string') {
      rung.add(`intent:${meta.paymentIntentId}`);
      if (meta.kind === 'buyer_claim') {
        rung.add(`claim:${meta.paymentIntentId}`);
      }
    }
    if (row.type === 'booking_request' && typeof meta.bookingId === 'string') {
      rung.add(`booking_request:${meta.bookingId}`);
    }
  }
  return counted.filter(
    item => !rung.has(item.key) && !(item.countedBy ?? []).some(by => rung.has(by))
  ).length;
}
