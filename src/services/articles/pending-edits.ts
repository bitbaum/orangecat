/**
 * Changes to a published article that its readers do not have yet. They are
 * kept on the account, apart from the article, until the author presses
 * Update: the article's own row is what readers are shown.
 */
import supabase from '@/lib/supabase/browser';
import type { DraftRef, DraftSave } from './drafts';
import {
  pendingAsVersion,
  readPendingEdit,
  settlePendingEdit,
  writePendingEdit,
} from './pending-edit-store';
import { problemBeforeSaving, problemFrom } from './save-problem';
import { readStoredArticle, writingMark, type WritingFields } from './stored';
import { keepVersion } from './versions';

/** `withdrawn`: the article was deleted or made private meanwhile, so it has no Update to wait for. */
export type PendingSave = DraftSave | { withdrawn: true };

/**
 * Keep these changes until Update. When another device changed them since this
 * one last looked (`seen`), its text is first put with the earlier versions.
 */
export async function savePendingEdit(
  userId: string,
  article: DraftRef,
  fields: WritingFields,
  seen: (string | null)[]
): Promise<PendingSave> {
  try {
    const problem = await problemBeforeSaving(userId);
    if (problem) {
      return { success: false, problem };
    }
    const stored = await readStoredArticle(article.id);
    if ('error' in stored) {
      return { success: false, problem: problemFrom(stored.error) };
    }
    if (!stored.article || stored.article.visibility === 'private') {
      return { withdrawn: true };
    }
    const existing = await readPendingEdit(supabase, article.id);
    if ('error' in existing) {
      return { success: false, problem: problemFrom(existing.error) };
    }
    const mark = writingMark(fields);
    if (existing.edit && ![mark, ...seen].includes(writingMark(existing.edit))) {
      if (!(await keepVersion(article.id, userId, pendingAsVersion(existing.edit)))) {
        return { success: false, problem: 'failed' };
      }
    }
    const { error } = await writePendingEdit(supabase, userId, article.id, fields);
    if (error) {
      return { success: false, problem: problemFrom(error) };
    }
    return { success: true, ref: article, mark };
  } catch (cause) {
    return {
      success: false,
      problem: problemFrom(cause instanceof Error ? cause.message : undefined),
    };
  }
}

/** Forget the pending changes: they were published, undone or thrown away. */
export function dropPendingEdit(
  userId: string,
  articleId: string,
  seen: (string | null)[]
): Promise<boolean> {
  return settlePendingEdit(supabase, userId, articleId, seen);
}
