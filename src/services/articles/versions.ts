/**
 * An article's earlier versions. Saving an article replaces its text, so each
 * save first keeps what it replaces (`article_versions`, the author's own rows
 * under row-level security). The author lists them and puts one back.
 */
import supabase from '@/lib/supabase/browser';
import { fromTable } from '@/lib/supabase/untyped';
import { DATABASE_TABLES } from '@/config/database-tables';
import { logger } from '@/utils/logger';

export interface ArticleText {
  title: string;
  body: string;
  excerpt?: string;
}

export interface ArticleVersionSummary {
  id: string;
  createdAt: string;
  title: string;
  words: number;
}

/** The most the list shows; older ones stay stored. */
export const VERSIONS_SHOWN = 30;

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
export async function keepVersion(
  articleId: string,
  authorId: string,
  stored: ArticleText
): Promise<boolean> {
  try {
    const { error } = await fromTable(supabase, DATABASE_TABLES.ARTICLE_VERSIONS).insert({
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

export async function listVersions(articleId: string): Promise<ArticleVersionSummary[] | null> {
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.ARTICLE_VERSIONS)
    .select('id, created_at, title, words')
    .eq('article_id', articleId)
    .order('created_at', { ascending: false })
    .limit(VERSIONS_SHOWN);
  if (error) {
    logger.error('Failed to list article versions', { error: error.message }, 'Articles');
    return null;
  }
  return ((data ?? []) as { id: string; created_at: string; title: string; words: number }[]).map(
    row => ({ id: row.id, createdAt: row.created_at, title: row.title, words: row.words })
  );
}

export async function getVersion(id: string): Promise<ArticleText | null> {
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.ARTICLE_VERSIONS)
    .select('title, body, excerpt')
    .eq('id', id)
    .maybeSingle();
  if (error || !data) {
    return null;
  }
  const row = data as { title: string; body: string; excerpt: string | null };
  return { title: row.title, body: row.body, excerpt: row.excerpt ?? undefined };
}
