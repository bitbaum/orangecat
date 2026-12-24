/** Change or delete an article from the editor. The rules are in `article-service.ts`. */
import { deleteEvent } from '@/services/timeline/mutations/events';
import { changeArticle, type ArticleWriteResult } from './article-service';
import { browserArticles } from './browser-store';
import type { CreateArticleInput } from './types';

export function updateArticle(
  article: { id: string; slug: string },
  input: CreateArticleInput
): Promise<ArticleWriteResult> {
  return changeArticle(browserArticles, article, input);
}

export async function deleteArticle(articleId: string): Promise<ArticleWriteResult> {
  const ok = await deleteEvent(articleId);
  return ok ? { success: true } : { success: false, error: 'Could not delete this article.' };
}
