/**
 * Keeping what a save is about to replace, by whoever is saving: the author in
 * the editor, or the Cat on the server. Listing and putting back is `versions.ts`.
 */
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { DATABASE_TABLES } from '@/config/database-tables';
import { logger } from '@/utils/logger';

export interface ArticleText {
  title: string;
  body: string;
  excerpt?: string;
}

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/** A save replaces something worth keeping when there was text and it is about to differ. */
export function replacesSomething(stored: ArticleText | null, next: ArticleText): boolean {
  if (!stored || !stored.body.trim()) {
    return false;
  }
  return stored.body !== next.body || stored.title !== next.title;
}

/**
 * Keep `stored` as a version. Never throws and never blocks the save: losing
 * a version is worse than nothing, but refusing the author's save is worse still.
 */
export async function keepArticleVersion(
  client: AnySupabaseClient,
  articleId: string,
  authorId: string,
  stored: ArticleText
): Promise<boolean> {
  try {
    const { error } = await fromTable(client, DATABASE_TABLES.ARTICLE_VERSIONS).insert({
      article_id: articleId,
      author_id: authorId,
      title: stored.title,
      body: stored.body,
      excerpt: stored.excerpt ?? null,
      words: wordCount(stored.body),
    });
    if (error) {
      logger.error('Failed to keep an article version', { error: error.message }, 'Articles');
      return false;
    }
    return true;
  } catch (err) {
    logger.error('Failed to keep an article version', { err }, 'Articles');
    return false;
  }
}
