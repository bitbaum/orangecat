/**
 * GET  /api/needs-you — everything that waits for this person, most pressing
 *      first, read from stored rows (src/domain/needs-you/read.ts). Asks no model.
 * POST /api/needs-you — opening Home: read again the sources of this person's
 *      projects whose day has passed (a fingerprint, no model), and answer how
 *      many changed, so the list can be read once more.
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiInternalError, apiRateLimited, apiSuccess } from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { getUserActorIds } from '@/domain/actors';
import { needsYou } from '@/domain/needs-you/read';
import { rereadSourcesOf } from '@/domain/projects/source-reread';
import { logger } from '@/utils/logger';

const serverClient = () => createAdminClient() as unknown as AnySupabaseClient;

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    // The person is the signed-in one, always: the list is never read for an id from the request.
    const items = await needsYou(serverClient(), request.user.id, {
      zone: request.nextUrl.searchParams.get('zone'),
    });
    return apiSuccess({ items });
  } catch (error) {
    logger.error('needs-you list could not be read', { error }, 'NeedsYouAPI');
    return apiInternalError('What waits for you could not be read');
  }
});

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const limit = await rateLimitWriteAsync(request.user.id);
    if (!limit.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(limit));
    }
    const admin = serverClient();
    const actorIds = await getUserActorIds(admin, request.user.id);
    return apiSuccess({ changed: await rereadSourcesOf(admin, actorIds) });
  } catch (error) {
    logger.error('sources could not be read again', { error }, 'NeedsYouAPI');
    return apiInternalError('Sources could not be read again');
  }
});
