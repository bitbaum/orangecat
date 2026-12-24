/**
 * Changes to a published article that its readers do not have yet. They are
 * kept on the account, apart from the article, until the author presses
 * Update: the article's own row is what readers are shown.
 */
import supabase from '@/lib/supabase/browser';
import { fromTable } from '@/lib/supabase/untyped';
import { DATABASE_TABLES } from '@/config/database-tables';
import { UNTITLED_ARTICLE } from '@/config/articles';
import { logger } from '@/utils/logger';
import type { DraftRef, DraftSave } from './drafts';
import { readPendingEdit } from './pending-edit-read';
import { problemBeforeSaving, problemFrom } from './save-problem';
import { writingMark, type WritingFields } from './stored';
import { keepVersion } from './versions';

/**
 * Keep these changes until Update. When another device changed them since this
 * one last looked (`base`), its text is first put with the earlier versions.
 */
export async function savePendingEdit(
  userId: string,
  article: DraftRef,
  fields: WritingFields,
  base: string | null
): Promise<DraftSave> {
  try {
    const problem = await problemBeforeSaving(userId);
    if (problem) {
      return { success: false, problem };
    }
    const existing = await readPendingEdit(supabase, article.id);
    if ('error' in existing) {
      return { success: false, problem: problemFrom(existing.error) };
    }
    if (existing.edit && writingMark(existing.edit) !== base) {
      const { title, ...rest } = existing.edit;
      const kept = await keepVersion(article.id, userId, {
        ...rest,
        title: title.trim() || UNTITLED_ARTICLE,
      });
      if (!kept) {
        return { success: false, problem: 'failed' };
      }
    }
    const { error } = await fromTable(supabase, DATABASE_TABLES.ARTICLE_PENDING_EDITS).upsert(
      {
        article_id: article.id,
        author_id: userId,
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
      return { success: false, problem: problemFrom(error.message) };
    }
    return { success: true, ref: article, mark: writingMark(fields) };
  } catch (cause) {
    return {
      success: false,
      problem: problemFrom(cause instanceof Error ? cause.message : undefined),
    };
  }
}

/** Forget the pending changes: they were published, undone or thrown away. */
export async function dropPendingEdit(articleId: string): Promise<boolean> {
  const { error } = await fromTable(supabase, DATABASE_TABLES.ARTICLE_PENDING_EDITS)
    .delete()
    .eq('article_id', articleId);
  if (error) {
    logger.error('Failed to drop pending changes', { error: error.message }, 'Articles');
  }
  return !error;
}
