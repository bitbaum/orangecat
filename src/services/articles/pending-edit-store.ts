/**
 * An author's changes that wait for Update, read and kept with whichever client
 * the caller is signed in with: the editor in the browser, the edit page, the Cat.
 */
import { fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { DATABASE_TABLES } from '@/config/database-tables';
import { logger } from '@/utils/logger';
import type { WritingFields } from './article-row';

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

/** Forget the pending changes: they were published, undone or thrown away. */
export async function clearPendingEdit(
  client: AnySupabaseClient,
  articleId: string
): Promise<boolean> {
  const { error } = await fromTable(client, DATABASE_TABLES.ARTICLE_PENDING_EDITS)
    .delete()
    .eq('article_id', articleId);
  if (error) {
    logger.error('Failed to drop pending changes', { error: error.message }, 'Articles');
  }
  return !error;
}
