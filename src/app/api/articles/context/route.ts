import { NextRequest } from 'next/server';
import { compose } from '@/lib/api/compose';
import { withRateLimit } from '@/lib/api/withRateLimit';
import { withRequestId } from '@/lib/api/withRequestId';
import { apiError, apiSuccess, handleApiError } from '@/lib/api/standardResponse';
import { getArticleBySlug } from '@/services/articles/get-article';

// GET /api/articles/context?slug=<slug>
//
// Resolves minimal public context (slug, title, author) for the article a
// writer is responding to in `/articles/new?respondTo=<slug>`.
export const GET = compose(
  withRequestId(),
  withRateLimit('read')
)(async (request: NextRequest) => {
  try {
    const slug = (new URL(request.url).searchParams.get('slug') ?? '').trim();
    if (!slug || slug.length > 160) {
      return apiError('Missing article slug.', 'INVALID_SLUG', 400);
    }
    const article = await getArticleBySlug(slug);
    if (!article || article.visibility !== 'public') {
      return apiError('Article not found.', 'NOT_FOUND', 404);
    }
    return apiSuccess({
      slug: article.slug,
      title: article.title,
      author: article.author.name,
    });
  } catch (error) {
    return handleApiError(error);
  }
});
