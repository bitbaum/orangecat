/**
 * GET /api/unfurl?url=<a link to one of our pages>
 *
 * The card a post draws for a link to an OrangeCat page — an article, a post,
 * a profile, a pay link, a project, a group or any entity with a public page —
 * read from our own database (src/services/unfurl), never by fetching a page.
 * Only what a signed-out visitor could read is returned, so the answer is the
 * same for everyone and is cached publicly. A link that is not ours, or a
 * page with nothing public to show, is a 404 and the post shows a plain link.
 */

import { NextRequest } from 'next/server';
import { compose } from '@/lib/api/compose';
import { apiNotFound, apiSuccess, apiBadRequest } from '@/lib/api/standardResponse';
import { withRateLimit } from '@/lib/api/withRateLimit';
import { withRequestId } from '@/lib/api/withRequestId';
import { createPublicClient } from '@/lib/supabase/public';
import { parseInternalLink } from '@/lib/unfurl/internal-link';
import { loadLinkCard } from '@/services/unfurl/link-card.server';
import { logger } from '@/utils/logger';

export const GET = compose(
  withRequestId(),
  withRateLimit('read')
)(async (request: NextRequest) => {
  const raw = request.nextUrl.searchParams.get('url');
  const link = raw ? parseInternalLink(raw) : null;
  if (!link) {
    return apiBadRequest('Expected a link to an OrangeCat page.');
  }
  const card = await loadLinkCard(createPublicClient(), link).catch(err => {
    logger.warn('Link card failed to load', { err, kind: link.kind }, 'Unfurl');
    return null;
  });
  if (!card) {
    return apiNotFound('Nothing public to show for this link.');
  }
  return apiSuccess(card, { cache: 'MEDIUM' });
});
