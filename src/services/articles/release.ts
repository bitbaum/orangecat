/** Publish a draft from the editor. The rules are in `article-service.ts`. */
import { UNTITLED_ARTICLE } from '@/config/articles';
import { releaseArticle, type PublishArticleResult } from './article-service';
import { browserArticles } from './browser-store';
import type { DraftRef } from './drafts';
import type { CreateArticleInput } from './types';

export function releaseDraft(
  user: { id: string },
  draft: DraftRef,
  input: CreateArticleInput
): Promise<PublishArticleResult> {
  return releaseArticle(browserArticles, user, draft, input);
}

/**
 * Publish a draft as it is saved now, from its reading page. Read again first:
 * the page may have been opened before the last change was saved.
 */
export async function releaseSavedDraft(
  user: { id: string },
  draft: DraftRef,
  visibility: 'public' | 'followers'
): Promise<PublishArticleResult> {
  const stored = await browserArticles.read(draft.id);
  if ('error' in stored || !stored.article) {
    return { success: false, error: 'The draft could not be read, so nothing was published.' };
  }
  const { title, body, excerpt, coverImage, respondTo } = stored.article;
  if (title === UNTITLED_ARTICLE) {
    return { success: false, error: 'This draft has no title yet. Press Edit and give it one.' };
  }
  return releaseDraft(user, draft, { title, body, excerpt, coverImage, respondTo, visibility });
}
