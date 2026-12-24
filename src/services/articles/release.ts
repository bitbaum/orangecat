/** Publish a draft from the editor. The rules are in `article-service.ts`. */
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
