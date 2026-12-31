/**
 * What /discover shows, decided on the server from its URL.
 *
 *   no query, no type  → the shelf: what was just listed, then one rail per
 *                        kind of thing, then the rest as chips. It ends. What
 *                        stands in front follows the shop window's rules
 *                        (./window.ts): pictures first, a few per seller, no
 *                        price far outside its kind.
 *   a type             → that kind, newest first, a page at a time.
 *   a query            → everything public that matches, typo-tolerant and
 *                        ranked (services/search/find.ts, the same search
 *                        as ⌘K), with how many of each kind matched; a type
 *                        narrows it.
 *
 * Every mode reads the one search engine (services/search/public-search.ts),
 * so what the ⌘K palette found is what "See all results" shows. The shelf and
 * the counts are the same for every visitor and cached for two minutes.
 */

import { unstable_cache } from 'next/cache';
import {
  DISCOVER_MAX_RAILS,
  DISCOVER_ORDER,
  DISCOVER_PAGE_SIZE,
  DISCOVER_RAIL_SIZE,
  DISCOVER_SEARCH_DEPTH,
  DISCOVER_SHELF_DEPTH,
} from '@/config/discover-tabs';
import { getAdminClient } from '@/lib/supabase/admin';
import {
  countPublic,
  searchPublic,
  type PublicHit,
  type PublicHitType,
} from '@/services/search/public-search';
import { findPublic, type FoundHit } from '@/services/search/find';
import type { DiscoverParams } from './params';
import { withoutTestListings } from './quality';
import { sellersOf } from './sellers';
import { farOutPrices, justListed, rail, type Sellers } from './window';

export type TypeCounts = Partial<Record<PublicHitType, number>>;

export interface DiscoverRail {
  type: PublicHitType;
  hits: PublicHit[];
  total: number;
}

export type DiscoverView =
  | {
      mode: 'shelf';
      counts: TypeCounts;
      fresh: PublicHit[];
      rails: DiscoverRail[];
      /** Kinds with listings that did not get a rail. */
      more: PublicHitType[];
    }
  | {
      mode: 'browse';
      counts: TypeCounts;
      type: PublicHitType;
      hits: PublicHit[];
      total: number;
      hasMore: boolean;
      /** When the kind has nothing public: what was just listed, so the page is never empty. */
      fallback: PublicHit[];
    }
  | {
      mode: 'search';
      /** Matches per kind, for this query. */
      counts: TypeCounts;
      hits: FoundHit[];
      total: number;
      hasMore: boolean;
      /** More matched than were fetched; totals are a floor. */
      capped: boolean;
      /** When nothing matched: what was just listed, so the page is never empty. */
      fallback: PublicHit[];
      /** When nothing matched: the closest query of words that exist. */
      suggestion: string | null;
    };

/** The kinds present in `counts`, in the order a visitor meets them. */
export function presentTypes(counts: TypeCounts): PublicHitType[] {
  return DISCOVER_ORDER.filter(type => (counts[type] ?? 0) > 0);
}

/**
 * The shelf from one browse of every kind (the newest DISCOVER_SHELF_DEPTH of
 * each), so "Just listed" needs no second query. What stands in front is
 * decided by ./window.ts; `sellers` says whose each listing is, and a listing
 * without one is counted against nobody.
 */
export function buildShelf(hits: PublicHit[], counts: TypeCounts, sellers: Sellers = {}) {
  const byType = new Map<PublicHitType, PublicHit[]>();
  for (const hit of hits) {
    byType.set(hit.type, [...(byType.get(hit.type) ?? []), hit]);
  }
  const types = presentTypes(counts).filter(type => byType.has(type));
  const far = farOutPrices(hits);
  return {
    // Things listed, not people joining: a new account is not a listing,
    // and sign-ups outnumber listings, so they would fill the row.
    fresh: justListed(
      hits.filter(hit => hit.type !== 'profile'),
      sellers,
      far,
      DISCOVER_RAIL_SIZE
    ),
    rails: types.slice(0, DISCOVER_MAX_RAILS).map(type => ({
      type,
      hits: rail(byType.get(type) ?? [], far, DISCOVER_RAIL_SIZE),
      total: counts[type] ?? 0,
    })),
    more: types.slice(DISCOVER_MAX_RAILS),
  };
}

// strict: a failed read throws instead of being cached for two minutes as
// zero. The listings themselves go to discover/error.tsx (Try again); the
// counts only decorate the chips, so a failed count is caught below and the
// page draws without numbers rather than not at all.
const cachedCountsStrict = unstable_cache(
  () => countPublic(getAdminClient(), { strict: true }),
  ['discover-counts'],
  { revalidate: 120 }
);

async function cachedCounts(): Promise<TypeCounts> {
  try {
    return await cachedCountsStrict();
  } catch {
    return {};
  }
}

/** The shelf's listings and whose they are, read together and cached together. */
const cachedShelf = unstable_cache(
  async (): Promise<{ hits: PublicHit[]; sellers: Sellers }> => {
    const client = getAdminClient();
    const hits = withoutTestListings(
      (
        await searchPublic(client, {
          perType: DISCOVER_SHELF_DEPTH,
          limit: DISCOVER_SHELF_DEPTH * DISCOVER_ORDER.length,
          strict: true,
        })
      ).hits
    );
    return { hits, sellers: await sellersOf(client, hits) };
  },
  // Not the old key: what is cached under it has another shape.
  ['discover-window'],
  { revalidate: 120 }
);

/** "Just listed" by itself, for a page with nothing of its own to show. */
async function cachedJustListed(): Promise<PublicHit[]> {
  const { hits, sellers } = await cachedShelf();
  return buildShelf(hits, {}, sellers).fresh;
}

/**
 * Discover's "Just listed", for a page that is not Discover (the home page
 * shows it as proof that people make things here). The same cached rows and
 * the same rules for what stands in front, so the two can never disagree. A
 * failed read is an empty list: that page leaves the row out rather than
 * failing with it.
 */
export async function loadJustListed(): Promise<PublicHit[]> {
  try {
    return await cachedJustListed();
  } catch {
    return [];
  }
}

export async function loadDiscoverView({ q, type, page }: DiscoverParams): Promise<DiscoverView> {
  const shown = DISCOVER_PAGE_SIZE * page;

  if (q) {
    const found = await findPublic(q, { limit: DISCOVER_SEARCH_DEPTH });
    const hits = withoutTestListings(found.hits);
    const total = found.total - (found.hits.length - hits.length);
    const { suggestion } = found;
    const counts: TypeCounts = {};
    for (const hit of hits) {
      counts[hit.type] = (counts[hit.type] ?? 0) + 1;
    }
    const matching = type ? hits.filter(hit => hit.type === type) : hits;
    const fallback = hits.length === 0 ? await cachedJustListed() : [];
    return {
      mode: 'search',
      counts,
      hits: matching.slice(0, shown),
      total: type ? matching.length : total,
      hasMore: matching.length > shown,
      capped: total > hits.length,
      fallback,
      suggestion,
    };
  }

  if (type) {
    const [counts, browsed] = await Promise.all([
      cachedCounts(),
      searchPublic(getAdminClient(), { types: [type], limit: shown, strict: true }),
    ]);
    const { total } = browsed;
    const hits = withoutTestListings(browsed.hits);
    const fallback = hits.length === 0 ? await cachedJustListed() : [];
    // More exist only past the rows this page asked for. Comparing with the
    // hits kept would offer "Show more" for ever whenever a row is dropped
    // after the query: the next page asks again and drops the same row.
    return { mode: 'browse', counts, type, hits, total, hasMore: total > shown, fallback };
  }

  const [counts, shelf] = await Promise.all([cachedCounts(), cachedShelf()]);
  return { mode: 'shelf', counts, ...buildShelf(shelf.hits, counts, shelf.sellers) };
}
