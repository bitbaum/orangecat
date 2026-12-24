/** Publish an article from the editor. The rules are in `article-service.ts`. */
import { createArticle, type PublishArticleResult } from './article-service';
import { browserArticles } from './browser-store';
import type { CreateArticleInput } from './types';

export function publishArticle(
  user: { id: string },
  input: CreateArticleInput
): Promise<PublishArticleResult> {
  return createArticle(browserArticles, user, input);
}
