/**
 * An author's changes that wait for Update, read and kept with whichever client
 * the caller is signed in with: the editor in the browser, the edit page, the Cat.
 */
import { fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { DATABASE_TABLES } from '@/config/database-tables';
import { logger } from '@/utils/logger';
import { UNTITLED_ARTICLE } from '@/config/articles';
import { writingMark, type WritingFields } from './article-row';
import { keepArticleVersion, type ArticleText } from './version-keep';

interface PendingRow {
  title: string;
  body: string;
  excerpt: string;
  cover_image: string;
  visibility: WritingFields['visibility'];
}

const toFields = (row: PendingRow): WritingFields => ({
  title: row.title,
  body: row.body,
  excerpt: row.excerpt,
  coverImage: row.cover_image,
  visibility: row.visibility,
});

/** The author's changes that wait for Update. The caller brings the client it is signed in with. */
export async function readPendingEdit(
  client: AnySupabaseClient,
  articleId: string
): Promise<{ edit: WritingFields | null } | { error: string }> {
  const { data, error } = await fromTable(client, DATABASE_TABLES.ARTICLE_PENDING_EDITS)
    .select('title, body, excerpt, cover_image, visibility')
    .eq('article_id', articleId)
    .maybeSingle();
  if (error) {
    logger.error('Failed to read pending changes', { error: error.message }, 'Articles');
    return { error: error.message };
  }
  return { edit: data ? toFields(data as PendingRow) : null };
}

/** Keep these changes until Update, in place of any that already wait. */
export async function writePendingEdit(
  client: AnySupabaseClient,
  authorId: string,
  articleId: string,
  fields: WritingFields
): Promise<{ error?: string }> {
  const { error } = await fromTable(client, DATABASE_TABLES.ARTICLE_PENDING_EDITS).upsert(
    {
      article_id: articleId,
      author_id: authorId,
      title: fields.title,
      body: fields.body,
      excerpt: fields.excerpt,
      cover_image: fields.coverImage,
      visibility: fields.visibility,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'article_id' }
  );
  if (error) {
    logger.error('Failed to keep pending changes', { error: error.message }, 'Articles');
  }
  return error ? { error: error.message } : {};
}

/** Pending changes as an earlier version, which has to have a title. */
export const pendingAsVersion = (edit: WritingFields): ArticleText => ({
  title: edit.title.trim() || UNTITLED_ARTICLE,
  body: edit.body,
  excerpt: edit.excerpt,
});

/**
 * The pending changes are done with. `seen` are the marks of what the caller
 * knows: words another device put there meanwhile go with the earlier versions
 * first, and stay where they are when that does not work.
 */
export async function settlePendingEdit(
  client: AnySupabaseClient,
  authorId: string,
  articleId: string,
  seen: (string | null)[]
): Promise<boolean> {
  const existing = await readPendingEdit(client, articleId);
  if ('error' in existing) {
    return false;
  }
  if (!existing.edit) {
    return true;
  }
  if (
    !seen.includes(writingMark(existing.edit)) &&
    !(await keepArticleVersion(client, articleId, authorId, pendingAsVersion(existing.edit)))
  ) {
    return false;
  }
  return clearPendingEdit(client, articleId);
}

async function clearPendingEdit(client: AnySupabaseClient, articleId: string): Promise<boolean> {
  const { error } = await fromTable(client, DATABASE_TABLES.ARTICLE_PENDING_EDITS)
    .delete()
    .eq('article_id', articleId);
  if (error) {
    logger.error('Failed to drop pending changes', { error: error.message }, 'Articles');
  }
  return !error;
}
