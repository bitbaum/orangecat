/**
 * Changes to a published article that its readers do not have yet. They are
 * kept on the account, apart from the article, until the author presses
 * Update: the article's own row is what readers are shown.
 */
import supabase from '@/lib/supabase/browser';
import { UNTITLED_ARTICLE } from '@/config/articles';
import type { DraftRef, DraftSave } from './drafts';
import { clearPendingEdit, readPendingEdit, writePendingEdit } from './pending-edit-store';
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
    const { error } = await writePendingEdit(supabase, userId, article.id, fields);
    if (error) {
      return { success: false, problem: problemFrom(error) };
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
export function dropPendingEdit(articleId: string): Promise<boolean> {
  return clearPendingEdit(supabase, articleId);
}
