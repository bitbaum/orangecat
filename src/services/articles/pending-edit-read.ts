/** Reading an author's pending changes, for the edit page on the server and the editor in the browser. */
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
