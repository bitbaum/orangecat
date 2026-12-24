/**
 * Server-side article reads. Articles are `timeline_events` rows flagged with
 * `metadata.is_article`; we read them through the `enriched_timeline_events`
 * view (joins actor data for the byline).
 */

import { cache } from 'react';
import { createServerClient } from '@/lib/supabase/server';
import { fromTable, looseClient } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { DATABASE_TABLES } from '@/config/database-tables';
import { logger } from '@/utils/logger';
import { ARTICLE_METADATA_FLAG } from '@/config/articles';
import { bylineName } from '@/utils/byline';
import type { Article, ArticleMetadataPayload, ArticleSummary } from './types';

interface AuthorProfileData {
  id: string;
  username?: string;
  display_name?: string;
  avatar_url?: string;
}

export interface EnrichedArticleRow {
  id: string;
  title: string | null;
  description: string | null;
  visibility: string | null;
  event_timestamp: string;
  is_deleted: boolean | null;
  actor_id: string;
  actor_data: AuthorProfileData | null;
  metadata: { is_article?: boolean; article?: Partial<ArticleMetadataPayload> } | null;
}

const ENRICHED_VIEW = DATABASE_TABLES.ENRICHED_TIMELINE_EVENTS;

/** Columns needed to render an article — never `select('*')`. */
const ARTICLE_COLUMNS =
  'id, title, description, visibility, event_timestamp, is_deleted, actor_id, actor_data, metadata';

/**
 * The same for a list, without the text: the database leaves it out
 * (`card_metadata`, migration 20261224140000), so a page of thirty articles
 * does not send thirty articles.
 */
const ARTICLE_SUMMARY_COLUMNS = ARTICLE_COLUMNS.replace('metadata', 'metadata:card_metadata');

function rowToSummary(row: EnrichedArticleRow): ArticleSummary | null {
  const payload = row.metadata?.article;
  if (!payload?.slug || !['public', 'followers', 'private'].includes(row.visibility ?? '')) {
    return null;
  }

  const profile = row.actor_data;
  return {
    id: row.id,
    slug: payload.slug,
    title: row.title ?? 'Untitled',
    excerpt: row.description ?? '',
    coverImage: payload.cover_image || undefined,
    readingTime: payload.reading_time ?? 1,
    visibility: row.visibility as Article['visibility'],
    publishedAt: row.event_timestamp,
    author: {
      id: profile?.id ?? row.actor_id,
      name: bylineName(profile?.display_name, profile?.username),
      username: profile?.username,
      avatarUrl: profile?.avatar_url,
    },
    authorProfileId: row.actor_id,
    respondTo: payload.respond_to?.slug ? payload.respond_to : undefined,
  };
}

export function rowToArticle(row: EnrichedArticleRow): Article | null {
  const summary = rowToSummary(row);
  const body = row.metadata?.article?.body;
  return summary && typeof body === 'string' ? { ...summary, body } : null;
}

const summaries = (rows: EnrichedArticleRow[]): ArticleSummary[] =>
  rows.map(rowToSummary).filter((a): a is ArticleSummary => a !== null);

/**
 * The row behind /articles/<slug>, or null. The address is a column with an
 * index, so opening an article does not read through every post there is. The
 * oldest wins should two authors ever share one, so a link never changes hands.
 */
export async function readRowBySlug(
  client: AnySupabaseClient,
  slug: string
): Promise<EnrichedArticleRow | null> {
  const { data: found } = await fromTable(client, DATABASE_TABLES.TIMELINE_EVENTS)
    .select('id')
    .eq('article_slug', slug)
    .eq('is_deleted', false)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!found) {
    return null;
  }
  const { data } = await looseClient(client)
    .from(ENRICHED_VIEW)
    .select(ARTICLE_COLUMNS)
    .eq('id', (found as { id: string }).id)
    .maybeSingle<EnrichedArticleRow>();
  return data;
}

/**
 * Fetch a single article by slug. Non-public articles are returned only to their
 * author or an eligible follower (the server client carries session cookies).
 *
 * React cache(): generateMetadata and the page body both call this with the
 * same slug in one request — without dedupe the DB round-trip (plus two auth
 * lookups for non-public articles) ran twice before first paint.
 */
export const getArticleBySlug = cache(async (slug: string): Promise<Article | null> => {
  try {
    const supabase = await createServerClient();
    const data = await readRowBySlug(supabase, slug);
    if (!data) {
      return null;
    }

    const article = rowToArticle(data);
    if (!article) {
      return null;
    }

    if (article.visibility !== 'public') {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        return null;
      }
      // This legacy timeline FK references profiles(id), not actors(id).
      // Match the same profile identity that the writer and RLS policies use.
      if (user.id !== article.authorProfileId) {
        if (article.visibility !== 'followers') {
          return null;
        }
        const { data: follow, error: followError } = await supabase
          .from(DATABASE_TABLES.FOLLOWS)
          .select('follower_id')
          .eq('follower_id', user.id)
          .eq('following_id', article.authorProfileId)
          .limit(1)
          .maybeSingle();
        if (followError || !follow) {
          return null;
        }
      }
    }

    return article;
  } catch (err) {
    logger.error('Failed to fetch article by slug', { err, slug }, 'Articles');
    return null;
  }
});

/** Timeline authors are profile IDs, as defined by the table FK and RLS. */
export async function isCurrentUserArticleAuthor(authorProfileId: string): Promise<boolean> {
  try {
    const supabase = await createServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return !!user && user.id === authorProfileId;
  } catch {
    return false;
  }
}

/** List public, published articles, newest first. */
export async function listPublishedArticles(limit = 30): Promise<ArticleSummary[]> {
  try {
    const supabase = await createServerClient();
    const { data, error } = await looseClient(supabase)
      .from(ENRICHED_VIEW)
      .select(ARTICLE_SUMMARY_COLUMNS)
      .eq(`metadata->>${ARTICLE_METADATA_FLAG}`, 'true')
      .eq('visibility', 'public')
      .eq('is_deleted', false)
      .order('event_timestamp', { ascending: false })
      .limit(limit)
      .returns<EnrichedArticleRow[]>();

    if (error || !data) {
      return [];
    }
    return summaries(data);
  } catch (err) {
    logger.error('Failed to list published articles', { err }, 'Articles');
    return [];
  }
}

/** Minimal reference to a public article — enough for sitemap/feed URLs. */
export interface PublicArticleRef {
  slug: string;
  publishedAt: string;
}

/**
 * List slug + publish date of public articles. Unlike the functions above,
 * the CALLER supplies the client: sitemap generation runs outside a request
 * (no cookies for createServerClient), so it passes the admin client instead.
 */
export async function listPublicArticleRefs(
  client: AnySupabaseClient,
  limit = 500
): Promise<PublicArticleRef[]> {
  const { data, error } = await looseClient(client)
    .from(ENRICHED_VIEW)
    .select(ARTICLE_SUMMARY_COLUMNS)
    .eq(`metadata->>${ARTICLE_METADATA_FLAG}`, 'true')
    .eq('visibility', 'public')
    .eq('is_deleted', false)
    .order('event_timestamp', { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`listPublicArticleRefs failed: ${error.message}`);
  }

  return summaries((data ?? []) as unknown as EnrichedArticleRow[]).map(
    ({ slug, publishedAt }) => ({ slug, publishedAt })
  );
}

/**
 * List one author's articles, newest first. Public articles are visible to
 * everyone; non-public (followers/private) ones are included only when the
 * viewer is the author (`includeNonPublic`). `authorUserId` is an auth user id —
 * the profile id referenced by timeline_events.actor_id.
 */
export async function listArticlesByAuthor(
  authorUserId: string,
  options: { includeNonPublic?: boolean; limit?: number } = {}
): Promise<ArticleSummary[]> {
  const { includeNonPublic = false, limit = 50 } = options;
  try {
    const supabase = await createServerClient();
    const {
      data: { user },
    } = includeNonPublic ? await supabase.auth.getUser() : { data: { user: null } };
    const canIncludeNonPublic = includeNonPublic && user?.id === authorUserId;

    let query = looseClient(supabase)
      .from(ENRICHED_VIEW)
      .select(ARTICLE_SUMMARY_COLUMNS)
      .eq(`metadata->>${ARTICLE_METADATA_FLAG}`, 'true')
      .eq('actor_id', authorUserId)
      .eq('is_deleted', false)
      .order('event_timestamp', { ascending: false })
      .limit(limit);

    if (!canIncludeNonPublic) {
      query = query.eq('visibility', 'public');
    }

    const { data, error } = await query.returns<EnrichedArticleRow[]>();
    if (error || !data) {
      return [];
    }
    return summaries(data);
  } catch (err) {
    logger.error('Failed to list articles by author', { err, authorUserId }, 'Articles');
    return [];
  }
}

/** Public articles written in response to another article, newest first. */
export async function listArticleResponses(slug: string, limit = 20): Promise<ArticleSummary[]> {
  try {
    const supabase = await createServerClient();
    const { data, error } = await looseClient(supabase)
      .from(ENRICHED_VIEW)
      .select(ARTICLE_SUMMARY_COLUMNS)
      .eq(`metadata->>${ARTICLE_METADATA_FLAG}`, 'true')
      .eq('metadata->article->respond_to->>slug', slug)
      .eq('visibility', 'public')
      .eq('is_deleted', false)
      .order('event_timestamp', { ascending: false })
      .limit(limit)
      .returns<EnrichedArticleRow[]>();

    if (error || !data) {
      return [];
    }
    return summaries(data);
  } catch (err) {
    logger.error('Failed to list article responses', { err, slug }, 'Articles');
    return [];
  }
}

/**
 * The signed-in writer's drafts: their own articles saved "Only me", newest
 * first. Empty for a visitor.
 */
export async function listOwnDrafts(): Promise<ArticleSummary[]> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return [];
  }
  const mine = await listArticlesByAuthor(user.id, { includeNonPublic: true });
  return mine.filter(article => article.visibility === 'private');
}
