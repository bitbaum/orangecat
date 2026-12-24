/**
 * An article's earlier versions. Saving an article replaces its text, so each
 * save first keeps what it replaces (`article_versions`, the author's own rows
 * under row-level security). The author lists them and puts one back.
 */
import supabase from '@/lib/supabase/browser';
import { fromTable } from '@/lib/supabase/untyped';
import { DATABASE_TABLES } from '@/config/database-tables';
import { logger } from '@/utils/logger';
import { keepArticleVersion, type ArticleText } from './version-keep';

export { replacesSomething, wordCount, type ArticleText } from './version-keep';

export interface ArticleVersionSummary {
  id: string;
  createdAt: string;
  title: string;
  words: number;
}

/** The most the list shows; older ones stay stored. */
export const VERSIONS_SHOWN = 30;

/** Keep `stored` as a version, as the person signed in to this browser. */
export function keepVersion(
  articleId: string,
  authorId: string,
  stored: ArticleText
): Promise<boolean> {
  return keepArticleVersion(supabase, articleId, authorId, stored);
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
