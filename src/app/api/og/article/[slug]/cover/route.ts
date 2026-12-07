/**
 * GET /api/og/article/[slug]/cover — the article's cover as a share picture:
 * 1200×630 JPEG, small enough for WhatsApp (see `@/lib/og/share-photo`).
 *
 * The page's og:image points here instead of at the raw upload, which can be
 * any size — a 949 KB cover made WhatsApp drop the preview to a bare URL.
 * Public articles only, same gate as the card route. Anything that cannot be
 * shrunk sends the previewer to the generated card instead of a broken image.
 */

import { getArticleBySlug } from '@/services/articles/get-article';
import { loadImageBytes } from '@/lib/og/card-parts';
import { photoToShareJpeg, shareJpegResponse } from '@/lib/og/share-photo';
import { SITE_URL } from '@/config/brand';

interface RouteContext {
  params: Promise<{ slug: string }>;
}

export async function GET(_req: Request, { params }: RouteContext) {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);

  if (!article || article.visibility !== 'public') {
    return new Response('Not found', { status: 404 });
  }

  const image = await loadImageBytes(article.coverImage);
  const jpeg = image ? await photoToShareJpeg(image.bytes) : null;
  if (!jpeg) {
    return Response.redirect(`${SITE_URL}/api/og/article/${encodeURIComponent(article.slug)}`, 302);
  }
  return shareJpegResponse(jpeg);
}
