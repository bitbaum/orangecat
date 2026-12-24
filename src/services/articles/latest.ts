/**
 * What the account has of an article right now. The browser's Back button
 * shows the editor as it was first opened, with the text from before the last
 * saves; going on from there would leave the newer words behind.
 */
import supabase from '@/lib/supabase/browser';
import { UNTITLED_ARTICLE } from '@/config/articles';
import { readPendingEdit } from './pending-edit-store';
import { readStoredArticle, type WritingFields } from './stored';

/** Null when it could not be read, or is no longer the draft or the published article it was. */
export async function readLatestWriting(
  articleId: string,
  published: boolean
): Promise<{ live: WritingFields; current: WritingFields } | null> {
  try {
    const stored = await readStoredArticle(articleId);
    const article = 'article' in stored ? stored.article : null;
    if (!article || published === (article.visibility === 'private')) {
      return null;
    }
    const { title, excerpt, coverImage, body, visibility } = article;
    const live: WritingFields = {
      title: !published && title === UNTITLED_ARTICLE ? '' : title,
      excerpt,
      coverImage,
      body,
      visibility,
    };
    if (!published) {
      return { live, current: live };
    }
    const pending = await readPendingEdit(supabase, articleId);
    return 'error' in pending ? null : { live, current: pending.edit ?? live };
  } catch {
    return null;
  }
}
