/**
 * Reading a draft through its invite link, and the author's own view of the
 * key. Server only: an invited reader has no right to the row under row-level
 * security, so the row is read with the service role AFTER the key in the
 * link has matched the key on the row. Nothing is returned on a miss, and a
 * released article is never served this way (it has its own, public, path).
 */
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerClient } from '@/lib/supabase/server';
import { DATABASE_TABLES } from '@/config/database-tables';
import { logger } from '@/utils/logger';
import {
  ARTICLE_COLUMNS,
  ENRICHED_VIEW,
  getArticleBySlug,
  rowToArticle,
  type EnrichedArticleRow,
} from './get-article';
import { isInviteKey, sameInviteKey } from './invite-key';
import type { Article } from './types';

type InviteMetadata = { article?: { invite_key?: unknown } } | null;

/** The private draft this slug and key open, or null. */
export async function getInvitedArticle(slug: string, key: unknown): Promise<Article | null> {
  if (!isInviteKey(key)) {
    return null;
  }
  try {
    const { data, error } = await createAdminClient()
      .from(ENRICHED_VIEW)
      .select(ARTICLE_COLUMNS)
      .eq('metadata->article->>slug', slug)
      .eq('is_deleted', false)
      .limit(1)
      .maybeSingle<EnrichedArticleRow>();
    if (error || !data || data.visibility !== 'private') {
      return null;
    }
    if (!sameInviteKey(key, (data.metadata as InviteMetadata)?.article?.invite_key)) {
      return null;
    }
    return rowToArticle(data);
  } catch (err) {
    logger.error('Failed to open a draft by invite', { err, slug }, 'Articles');
    return null;
  }
}

/** The key on the signed-in author's own draft, or null: there is none, or it is not theirs. */
export async function getOwnInviteKey(articleId: string): Promise<string | null> {
  try {
    const supabase = await createServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return null;
    }
    const { data } = await supabase
      .from(DATABASE_TABLES.TIMELINE_EVENTS)
      .select('actor_id, visibility, metadata')
      .eq('id', articleId)
      .maybeSingle<{ actor_id: string; visibility: string | null; metadata: InviteMetadata }>();
    if (!data || data.actor_id !== user.id || data.visibility !== 'private') {
      return null;
    }
    const key = data.metadata?.article?.invite_key;
    return isInviteKey(key) ? key : null;
  } catch (err) {
    logger.error('Failed to read a draft invite key', { err, articleId }, 'Articles');
    return null;
  }
}

/**
 * The article this visitor may read at this address: what their own session
 * allows, or failing that the draft their invite link opens.
 */
export async function getReadableArticle(slug: string, invite: unknown): Promise<Article | null> {
  return (await getArticleBySlug(slug)) ?? (await getInvitedArticle(slug, invite));
}
