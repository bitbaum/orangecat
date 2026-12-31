/**
 * /discover — the words in its URL, the order of its shelf, its copy.
 *
 * The page itself is driven by the search engine (services/search/
 * public-search.ts), which knows every public type. This file only decides
 * how those types are NAMED in a URL and in what order a visitor meets them.
 */

import type { PublicHitType } from '@/services/search/public-search';

/** First-fold copy on /discover. */
export const DISCOVER_HERO = {
  title: 'Discover',
  lede: 'People and the things they make, sell, fund and gather for. Paid directly, in Bitcoin or anything else.',
  searchPlaceholder: 'Search people and things…',
  cta: 'List yours',
  /** Under the lede: what "anything else" means, as a page. */
  waysToPay: 'Every way to pay, from Bitcoin to barter',
} as const;

/**
 * The `?type=` word for each kind of thing. Plural, because these URLs were
 * already shared and linked as `/discover?type=projects` before the page was
 * rebuilt; `people` and `profiles` both mean people.
 */
export const DISCOVER_TYPE_SLUGS = {
  profile: 'people',
  project: 'projects',
  product: 'products',
  service: 'services',
  cause: 'causes',
  event: 'events',
  loan: 'loans',
  investment: 'investments',
  asset: 'assets',
  group: 'groups',
  circle: 'circles',
  wishlist: 'wishlists',
  research: 'research',
  ai_assistant: 'ai_assistants',
  wallet: 'wallets',
  document: 'documents',
} as const satisfies Record<PublicHitType, string>;

const SLUG_ALIASES: Record<string, PublicHitType> = { profiles: 'profile' };

/**
 * The order a visitor meets things on the shelf and in the chips: what people
 * come to back or buy first, the rarer kinds after. Wallets and documents are
 * not public listings and never appear.
 */
export const DISCOVER_ORDER = [
  'project',
  'product',
  'service',
  'event',
  'cause',
  'profile',
  'group',
  'circle',
  'research',
  'wishlist',
  'loan',
  'investment',
  'asset',
  'ai_assistant',
] as const satisfies readonly PublicHitType[];

/** The type a `?type=` value names, or null for "everything". */
export function typeFromSlug(slug: string | null | undefined): PublicHitType | null {
  const s = (slug ?? '').trim().toLowerCase();
  if (!s || s === 'all') {
    return null;
  }
  const found = (Object.entries(DISCOVER_TYPE_SLUGS) as Array<[PublicHitType, string]>).find(
    ([, value]) => value === s
  );
  const type = found?.[0] ?? SLUG_ALIASES[s] ?? null;
  return type && DISCOVER_ORDER.some(candidate => candidate === type) ? type : null;
}

/** Cards per page of a grid; "Show more" adds this many. */
export const DISCOVER_PAGE_SIZE = 24;

/** Cards per rail on the shelf. */
export const DISCOVER_RAIL_SIZE = 8;

/** The most rows the search answers in one call (`lim` in search_public). */
export const SEARCH_PUBLIC_MAX_ROWS = 200;

/**
 * Listings of each kind read for the shelf: more than a rail, so that a
 * listing with a picture can move up into its rail, and "Just listed" still
 * has something to show once one seller's row of eight has been cut to two.
 * As many as fit in one answer of the search for every kind at once: past its
 * limit the oldest rows of all kinds are cut, and a kind with only old
 * listings would lose its rail.
 */
export const DISCOVER_SHELF_DEPTH = Math.floor(SEARCH_PUBLIC_MAX_ROWS / DISCOVER_ORDER.length);

/**
 * The shop window: what is put in front on the home page and on Discover's
 * shelf. Rules, not a hand-kept list; nothing here hides or changes a listing,
 * and every listing stays in its kind's list, in search and on its own page
 * (src/services/discover/window.ts).
 */
export const SHOP_WINDOW = {
  /** Listings one seller may have in "Just listed", so one account cannot fill it. */
  perSeller: 2,
  /** The kinds with a price somebody pays. A goal or an ask is not a price. */
  pricedKinds: ['product', 'service', 'event'],
  /**
   * A price more than this many times the usual one is not put in front. The
   * usual price is the median of the other listings of the same kind in the
   * same currency.
   */
  farOutTimes: 20,
  /** With fewer other prices than this to compare with, no price is judged. */
  minToCompare: 3,
} as const satisfies {
  perSeller: number;
  pricedKinds: readonly PublicHitType[];
  farOutTimes: number;
  minToCompare: number;
};

/**
 * Cards a rail shows from sm up; the rest are hidden until "See all". Mirrors
 * `.oc-discover-rail-item:nth-child(n + 5)` in globals.css — change both.
 */
export const DISCOVER_RAIL_VISIBLE = 4;

/** Rails on the shelf before the rest are offered as chips — enough to browse, few enough to finish. */
export const DISCOVER_MAX_RAILS = 6;

/**
 * Items a kind needs for its own chip in the row; kinds with fewer wait
 * behind one "More" chip. 14 chips, most leading to a single item, made the
 * row a list to read rather than a choice (journey review 2026-12-07, V3).
 */
export const DISCOVER_CHIP_MIN_ITEMS = 2;

/** Ranked hits fetched for a search; counts per kind come from these. */
export const DISCOVER_SEARCH_DEPTH = 100;
