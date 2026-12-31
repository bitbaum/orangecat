/**
 * The Cat's offers that bring money, worked out from stored rows and never by
 * a model: something is live and nobody can pay for it, it has no picture,
 * nothing has come in, backers have had no news, an event is over.
 *
 * An offer only ever opens a page, or hands the Cat a sentence it drafts from
 * and asks about. Nothing here publishes, posts, sends or pays.
 */

import { catHrefWithSentence } from '@/config/cat-door';
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { ENTITY_COVER } from '@/config/entity-cover';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import { LIVE_ENTITY_STATUSES } from '@/config/entity-status';
import { NEEDS_YOU_COPY, NEEDS_YOU_GROUP, NEEDS_YOU_TIMES } from '@/config/needs-you';
import { ROUTES } from '@/config/routes';
import { ownerPathFor } from '@/domain/entities/reach';
import { eventHasEnded } from '@/domain/events/time';
import { fromTable } from '@/lib/supabase/untyped';
import { rowsOf, type FeedContext, type NeedsYouItem } from '../types';
import { daysBetween } from '../when';

type Row = Record<string, unknown>;

interface Listing {
  type: EntityType;
  id: string;
  title: string;
  row: Row;
  /** The last change, which is also the latest it can have gone live. */
  touched: string;
}

/** The kinds somebody pays for. */
const PAID_KINDS: readonly EntityType[] = ['product', 'service', 'project', 'cause', 'event'];

/** Kinds that can carry an address of their own, beside their owner's ways to be paid. */
const OWN_ADDRESS: Partial<Record<EntityType, readonly string[]>> = {
  project: ['bitcoin_address', 'lightning_address'],
  cause: ['bitcoin_address', 'lightning_address'],
  event: ['bitcoin_address', 'lightning_address'],
};

const EXTRA: Partial<Record<EntityType, readonly string[]>> = {
  project: ['contributor_count', 'raised_amount'],
  event: ['start_date', 'end_date', 'is_all_day', 'timezone', 'is_free', 'current_attendees'],
};

function columnsOf(type: EntityType): string {
  const cover = ENTITY_COVER[type];
  return [
    ...new Set([
      'id',
      'title',
      'status',
      'created_at',
      'updated_at',
      'is_test',
      ...(cover ? [cover.field, ...(cover.gallery ?? [])] : []),
      ...(OWN_ADDRESS[type] ?? []),
      ...(EXTRA[type] ?? []),
    ]),
  ].join(', ');
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const filled = (value: unknown): boolean =>
  Array.isArray(value) ? value.some(v => text(v) !== '') : text(value) !== '';

function hasPicture(listing: Listing): boolean {
  const cover = ENTITY_COVER[listing.type];
  return !cover || [cover.field, ...(cover.gallery ?? [])].some(c => filled(listing.row[c]));
}

/** Everything of this person's that strangers can open and pay for, oldest first. */
async function liveListings(ctx: FeedContext): Promise<Listing[]> {
  const perKind = await Promise.all(
    PAID_KINDS.map(async type => {
      const rows = await rowsOf<Row>(
        fromTable(ctx.db, ENTITY_REGISTRY[type].tableName)
          .select(columnsOf(type))
          .in('actor_id', ctx.actorIds)
          .in('status', [...LIVE_ENTITY_STATUSES])
          .order('created_at', { ascending: true })
          .limit(50)
      ).catch((): Row[] => []);
      return rows
        .filter(row => row.is_test !== true && text(row.title) !== '')
        .map(row => ({
          type,
          id: String(row.id),
          title: text(row.title),
          row,
          touched: text(row.updated_at) || text(row.created_at) || ctx.now.toISOString(),
        }));
    })
  );
  return perKind.flat();
}

/** Whether the person has any way to be paid at all: a wallet, another way, or an address on their profile. */
async function canBePaid(ctx: FeedContext): Promise<boolean> {
  const [wallets, ways, profile] = await Promise.all([
    rowsOf<{ id: string }>(
      fromTable(ctx.db, DATABASE_TABLES.WALLETS)
        .select('id')
        .eq('profile_id', ctx.userId)
        .eq('is_active', true)
        .limit(1)
    ),
    rowsOf<{ id: string }>(
      fromTable(ctx.db, DATABASE_TABLES.PAYMENT_METHODS)
        .select('id')
        .eq('profile_id', ctx.userId)
        .eq('is_active', true)
        .limit(1)
    ),
    rowsOf<Row>(
      fromTable(ctx.db, DATABASE_TABLES.PROFILES)
        .select('lightning_address, bitcoin_address')
        .eq('id', ctx.userId)
        .limit(1)
    ),
  ]);
  return (
    wallets.length > 0 ||
    ways.length > 0 ||
    filled(profile[0]?.lightning_address) ||
    filled(profile[0]?.bitcoin_address)
  );
}

/** Over, as the event's own page decides it. */
const isOver = (listing: Listing, now: Date): boolean =>
  listing.type === 'event' && eventHasEnded(listing.row, now);

const pathOf = (listing: Listing): string => ownerPathFor(listing.type, { id: listing.id });
const pageOf = (listing: Listing): string =>
  `${ENTITY_REGISTRY[listing.type].publicBasePath}/${listing.id}`;

function noWayToPay(listings: Listing[], paid: boolean): NeedsYouItem[] {
  if (paid) {
    return [];
  }
  const stuck = listings.filter(
    l =>
      !(OWN_ADDRESS[l.type] ?? []).some(c => filled(l.row[c])) &&
      !(l.type === 'event' && l.row.is_free === true)
  );
  const first = stuck[0];
  return first
    ? [
        {
          key: 'no_way_to_pay',
          kind: 'no_way_to_pay',
          group: NEEDS_YOU_GROUP.no_way_to_pay,
          text: NEEDS_YOU_COPY.noWayToPay(first.title, stuck.length - 1),
          since: first.touched,
          action: { label: NEEDS_YOU_COPY.act.addWay, href: ROUTES.RECEIVE },
        },
      ]
    : [];
}

function noPicture(listings: Listing[]): NeedsYouItem[] {
  const bare = listings.filter(l => !hasPicture(l));
  const first = bare[0];
  return first
    ? [
        {
          key: `no_picture:${first.id}`,
          kind: 'no_picture',
          group: NEEDS_YOU_GROUP.no_picture,
          text: NEEDS_YOU_COPY.noPicture(first.title, bare.length - 1),
          since: first.touched,
          action: { label: NEEDS_YOU_COPY.act.addPicture, href: pathOf(first) },
        },
      ]
    : [];
}

/** Listings somebody already paid for, said they paid for, or took a seat at. */
async function withSomethingIn(ctx: FeedContext, listings: Listing[]): Promise<Set<string>> {
  const ids = listings.map(l => l.id);
  const touched = new Set<string>();
  for (const l of listings) {
    if (
      Number(l.row.contributor_count ?? 0) > 0 ||
      Number(l.row.raised_amount ?? 0) > 0 ||
      Number(l.row.current_attendees ?? 0) > 0
    ) {
      touched.add(l.id);
    }
  }
  if (ids.length === 0) {
    return touched;
  }
  const paid = await rowsOf<{ entity_id: string | null }>(
    fromTable(ctx.db, DATABASE_TABLES.PAYMENT_INTENTS)
      .select('entity_id')
      .eq('seller_id', ctx.userId)
      .in('entity_id', ids)
      .in('status', [STATUS.PAYMENT_INTENTS.PAID, STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED])
      .limit(500)
  );
  for (const row of paid) {
    if (row.entity_id) {
      touched.add(row.entity_id);
    }
  }
  return touched;
}

/** How long a quiet listing stays worth a word: after a month it is not news. */
const QUIET_UNTIL_MS = 30 * 24 * 60 * 60 * 1000;

function quiet(listings: Listing[], gotSomething: Set<string>, now: Date): NeedsYouItem[] {
  const age = (l: Listing) => now.getTime() - new Date(l.touched).getTime();
  const still = listings
    .filter(
      l =>
        !gotSomething.has(l.id) &&
        age(l) >= NEEDS_YOU_TIMES.quietAfterMs &&
        age(l) <= QUIET_UNTIL_MS &&
        // An event that is over is not waiting for buyers.
        !isOver(l, now)
    )
    .sort((a, b) => b.touched.localeCompare(a.touched));
  const newest = still[0];
  return newest
    ? [
        {
          key: `quiet:${newest.id}`,
          kind: 'quiet',
          group: NEEDS_YOU_GROUP.quiet,
          text: NEEDS_YOU_COPY.quiet(newest.title, daysBetween(newest.touched, now)),
          detail: NEEDS_YOU_COPY.quietDetail,
          since: newest.touched,
          action: { label: NEEDS_YOU_COPY.act.share, href: pageOf(newest) },
        },
      ]
    : [];
}

async function backersWithoutNews(ctx: FeedContext, listings: Listing[]): Promise<NeedsYouItem[]> {
  const backed = listings.filter(
    l =>
      l.type === 'project' &&
      (Number(l.row.contributor_count ?? 0) > 0 || Number(l.row.raised_amount ?? 0) > 0) &&
      ctx.now.getTime() - new Date(l.touched).getTime() >= NEEDS_YOU_TIMES.backersQuietMs
  );
  if (backed.length === 0) {
    return [];
  }
  const since = new Date(ctx.now.getTime() - NEEDS_YOU_TIMES.backersQuietMs).toISOString();
  const news = await rowsOf<{ subject_id: string | null }>(
    fromTable(ctx.db, DATABASE_TABLES.TIMELINE_EVENTS)
      .select('subject_id')
      .eq('subject_type', 'project')
      .in(
        'subject_id',
        backed.map(l => l.id)
      )
      .eq('is_deleted', false)
      .gte('event_timestamp', since)
      .limit(200)
  );
  const told = new Set(news.map(n => n.subject_id));
  const silent = backed.find(l => !told.has(l.id));
  return silent
    ? [
        {
          key: `backers:${silent.id}`,
          kind: 'backers',
          group: NEEDS_YOU_GROUP.backers,
          text: NEEDS_YOU_COPY.backers(silent.title),
          since: silent.touched,
          action: {
            label: NEEDS_YOU_COPY.act.draftUpdate,
            href: catHrefWithSentence(NEEDS_YOU_COPY.askCat.backers(silent.title)),
          },
        },
      ]
    : [];
}

function eventsOver(listings: Listing[], now: Date): NeedsYouItem[] {
  const over = listings.find(l => {
    if (!isOver(l, now)) {
      return false;
    }
    const ended = new Date(text(l.row.end_date) || text(l.row.start_date)).getTime();
    return Number.isFinite(ended) && now.getTime() - ended <= NEEDS_YOU_TIMES.eventOverForMs;
  });
  return over
    ? [
        {
          key: `event_over:${over.id}`,
          kind: 'event_over',
          group: NEEDS_YOU_GROUP.event_over,
          text: NEEDS_YOU_COPY.eventOver(over.title),
          since: text(over.row.end_date) || text(over.row.start_date) || over.touched,
          action: {
            label: NEEDS_YOU_COPY.act.wrapUp,
            href: catHrefWithSentence(NEEDS_YOU_COPY.askCat.eventOver(over.title)),
          },
        },
      ]
    : [];
}

/** Every offer there is a reason for; ./../read.ts shows the first few. */
export async function offers(ctx: FeedContext): Promise<NeedsYouItem[]> {
  if (ctx.actorIds.length === 0) {
    return [];
  }
  const listings = await liveListings(ctx);
  if (listings.length === 0) {
    return [];
  }
  const [paid, gotSomething, backers] = await Promise.all([
    canBePaid(ctx),
    withSomethingIn(ctx, listings),
    backersWithoutNews(ctx, listings),
  ]);
  return [
    ...noWayToPay(listings, paid),
    ...noPicture(listings),
    ...quiet(listings, gotSomething, ctx.now),
    ...backers,
    ...eventsOver(listings, ctx.now),
  ];
}
