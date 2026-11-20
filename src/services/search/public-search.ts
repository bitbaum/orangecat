/**
 * The one search over everything public — the ⌘K palette, /discover and its
 * counts all read it, so a hit in the palette is still there one click later.
 *
 * Backed by the search_public / public_counts RPCs
 * (supabase/migrations/20261012120000_one_search_engine.sql): accent-folded
 * full text, every word matched as a prefix ("lo" finds Loki), typo tolerance
 * ("lokii" finds Loki), and a ranking that puts an exact or leading title
 * match first. An empty query browses instead: everything public, newest first.
 *
 * Fixture patterns travel as RPC arguments from src/config/public-directory.ts,
 * the one list, so a count, a total and the rows it counts agree. The rule SQL
 * does not take (the "User" display name) is applied here to the rows returned;
 * the group-name check below repeats what SQL already did, from the same list.
 */

import { isMintedHandle } from '@/config/usernames';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import {
  EXACT_FIXTURE_USERNAMES,
  FIXTURE_GROUP_NAME_PATTERNS,
  FIXTURE_TITLE_LIKE_PATTERNS,
  FIXTURE_USERNAME_ILIKE_PATTERNS,
  isFixtureDisplayName,
  isFixtureGroupTitle,
} from '@/config/public-directory';
import { ROUTES } from '@/config/routes';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { logger } from '@/utils/logger';

/** Every type the engine returns: the public entity types, plus people. */
export type PublicHitType = EntityType | 'profile';

export interface PublicHit {
  type: PublicHitType;
  id: string;
  title: string;
  snippet: string;
  imageUrl: string | null;
  href: string;
  /** Price, goal or ask, in `currency`. Null when the type has none. */
  amount: number | null;
  currency: string | null;
  /** When an event starts. */
  startsAt: string | null;
  place: string | null;
  createdAt: string | null;
  /** The profile's chosen username, for an "@handle" line; null when it was minted. */
  handle: string | null;
  rank: number;
}

export interface PublicSearchPage {
  hits: PublicHit[];
  /** How many rows match in all, before limit and offset. */
  total: number;
}

export interface PublicSearchOptions {
  query?: string;
  types?: PublicHitType[];
  limit?: number;
  offset?: number;
  /** At most this many hits of any one type — keeps one type from filling a list. */
  perType?: number;
  /**
   * Collection words the typed words could mean (typo corrections from
   * searchkit). Any one of them makes a row a candidate.
   */
  terms?: string[];
  /**
   * Throw on a failed call instead of answering "nothing". For a page that
   * caches what it shows (/discover's shelf): an empty answer there was cached
   * and rendered as "That's everything for now" — a broken database read as an
   * empty marketplace. A throw reaches the route's error page and is not cached.
   */
  strict?: boolean;
}

export interface SearchRow {
  entity_type: string;
  id: string;
  title: string | null;
  snippet: string | null;
  image_url: string | null;
  path_key: string | null;
  amount: number | string | null;
  currency: string | null;
  starts_at: string | null;
  place: string | null;
  created_at: string | null;
  rank: number | null;
  total: number | string | null;
}

/** The fixture filters, as the RPCs take them. */
export const FIXTURE_RPC_ARGS = {
  p_exclude_title_like: [...FIXTURE_TITLE_LIKE_PATTERNS],
  p_exclude_handle_ilike: [...FIXTURE_USERNAME_ILIKE_PATTERNS],
  p_exclude_handles: [...EXACT_FIXTURE_USERNAMES],
  p_exclude_group_names: [...FIXTURE_GROUP_NAME_PATTERNS],
};

/**
 * Public page for a hit. Every entity type has a `publicBasePath` keyed by id
 * in the registry; two keys are not the id: a profile's username and a
 * group's slug.
 */
export function publicHref(type: string, id: string, pathKey: string | null): string {
  if (type === 'profile') {
    return ROUTES.PROFILES.VIEW(pathKey || id);
  }
  if (type === 'group') {
    return pathKey ? ROUTES.GROUPS.VIEW(pathKey) : ROUTES.GROUPS.LIST;
  }
  const meta = (ENTITY_REGISTRY as Partial<Record<string, { publicBasePath: string }>>)[type];
  return meta ? `${meta.publicBasePath}/${id}` : ROUTES.DISCOVER;
}

export function isFixtureHit(row: SearchRow): boolean {
  if (row.entity_type === 'group') {
    return isFixtureGroupTitle(row.title);
  }
  if (row.entity_type === 'profile') {
    return isFixtureDisplayName(row.title);
  }
  return false;
}

function toNumber(value: number | string | null): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * An image URL a browser can load from any page: absolute http(s), or
 * site-relative. Listings carry whatever their owner typed or an importer
 * wrote ("a.png", "data:…" blobs); anything else is no image, and the card
 * shows its initial instead of breaking.
 */
export function safeImageUrl(url: string | null): string | null {
  const u = (url ?? '').trim();
  return /^https?:\/\//i.test(u) || (u.startsWith('/') && !u.startsWith('//')) ? u : null;
}

export function toPublicHit(row: SearchRow): PublicHit {
  return {
    type: row.entity_type as PublicHitType,
    id: row.id,
    title: row.title ?? '',
    snippet: row.snippet ?? '',
    imageUrl: safeImageUrl(row.image_url),
    href: publicHref(row.entity_type, row.id, row.path_key),
    amount: toNumber(row.amount),
    currency: row.currency,
    startsAt: row.starts_at,
    place: row.place,
    createdAt: row.created_at,
    // A minted `user_<hex>` handle is an account id, not a name: no "@" line for it.
    handle:
      row.entity_type === 'profile' && row.path_key && !isMintedHandle(row.path_key)
        ? row.path_key
        : null,
    rank: row.rank ?? 0,
  };
}

/** Search (or, with no query, browse) everything public. Never throws unless `strict`. */
export async function searchPublic(
  client: AnySupabaseClient,
  {
    query = '',
    types,
    limit = 24,
    offset = 0,
    perType,
    terms,
    strict = false,
  }: PublicSearchOptions = {}
): Promise<PublicSearchPage> {
  try {
    const { data, error } = await client.rpc('search_public', {
      p_query: query.trim(),
      p_types: types && types.length > 0 ? types : null,
      p_limit: limit,
      p_offset: offset,
      p_per_type: perType ?? null,
      ...FIXTURE_RPC_ARGS,
      p_terms: terms && terms.length > 0 ? terms : null,
    } as never);
    if (error) {
      logger.warn('search_public failed', error, 'Search');
      if (strict) {
        throw new PublicSearchError('search_public failed');
      }
      return { hits: [], total: 0 };
    }
    const rows = (data as SearchRow[] | null) ?? [];
    return {
      hits: rows.filter(row => !isFixtureHit(row)).map(toPublicHit),
      total: toNumber(rows[0]?.total ?? 0) ?? 0,
    };
  } catch (error) {
    if (error instanceof PublicSearchError) {
      throw error;
    }
    logger.warn('search_public threw', error, 'Search');
    if (strict) {
      throw new PublicSearchError('search_public threw');
    }
    return { hits: [], total: 0 };
  }
}

/** A public search or count that failed, raised only when the caller asked (`strict`). */
export class PublicSearchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublicSearchError';
  }
}

/** How many public rows each type has, by the same rules as the search. */
export async function countPublic(
  client: AnySupabaseClient,
  { strict = false }: { strict?: boolean } = {}
): Promise<Partial<Record<PublicHitType, number>>> {
  try {
    const { data, error } = await client.rpc('public_counts', FIXTURE_RPC_ARGS as never);
    if (error) {
      logger.warn('public_counts failed', error, 'Search');
      if (strict) {
        throw new PublicSearchError('public_counts failed');
      }
      return {};
    }
    const counts: Partial<Record<PublicHitType, number>> = {};
    for (const row of (data as Array<{ entity_type: string; n: number | string }> | null) ?? []) {
      counts[row.entity_type as PublicHitType] = toNumber(row.n) ?? 0;
    }
    return counts;
  } catch (error) {
    if (error instanceof PublicSearchError) {
      throw error;
    }
    logger.warn('public_counts threw', error, 'Search');
    if (strict) {
      throw new PublicSearchError('public_counts threw');
    }
    return {};
  }
}

/** Every public title and handle — the text the search vocabulary is built from. */
export async function publicSearchText(
  client: AnySupabaseClient,
  { strict = false }: { strict?: boolean } = {}
): Promise<string[]> {
  try {
    const { data, error } = await client.rpc('public_search_text', FIXTURE_RPC_ARGS as never);
    if (error) {
      throw new Error('Search vocabulary is unavailable');
    }
    // A function with one output column returns SETOF text, which PostgREST
    // serves as plain strings; accept the object form too.
    return ((data as Array<string | { text: string }> | null) ?? [])
      .map(row => (typeof row === 'string' ? row : row?.text))
      .filter((text): text is string => typeof text === 'string');
  } catch (error) {
    logger.warn('public_search_text threw', error, 'Search');
    if (strict) {
      throw error;
    }
    return [];
  }
}
