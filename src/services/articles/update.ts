/**
 * Edit / delete an article. An article is a timeline_events row, so these wrap
 * the existing timeline mutations (updateEvent / deleteEvent) — RLS enforces
 * that only the author can change or remove it. On edit the slug follows a new
 * title but keeps its unique token, so every earlier URL still resolves (by the
 * token) and redirects to the current one — see `getArticleBySlug`.
 */

import { updateEvent, deleteEvent } from '@/services/timeline/mutations/events';
import { logger } from '@/utils/logger';
import { retitledArticleSlug } from '@/config/articles';
import { buildArticleMetadata, validateArticleInput } from './write-shared';
import type { CreateArticleInput } from './types';
import { apiErrorMessage } from '@/lib/api/errorMessage';

type ArticleWriteResult = { success: true } | { success: false; error: string };
type ArticleUpdateResult = { success: true; slug: string } | { success: false; error: string };

export async function updateArticle(
  article: { id: string; slug: string },
  input: CreateArticleInput
): Promise<ArticleUpdateResult> {
  const validation = validateArticleInput(input, 'save');
  if (!validation.success) {
    return validation;
  }
  const { title, body, excerpt, coverImage } = validation.value;
  const slug = retitledArticleSlug(article.slug, title);

  const result = await updateEvent(article.id, {
    title,
    description: excerpt,
    visibility: input.visibility,
    metadata: buildArticleMetadata({ title, body, excerpt, coverImage, slug }),
  });

  if (!result.success) {
    logger.error('Failed to update article', { error: result.error }, 'Articles');
    return { success: false, error: apiErrorMessage(result, 'Failed to save changes.') };
  }
  return { success: true, slug };
}

export async function deleteArticle(articleId: string): Promise<ArticleWriteResult> {
  const ok = await deleteEvent(articleId);
  return ok ? { success: true } : { success: false, error: 'Could not delete this article.' };
}
