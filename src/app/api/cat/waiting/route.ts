/**
 * GET /api/cat/waiting — everything that waits for this person's yes, from
 * their Cat and their bots. A yes or a no goes to /api/cat/actions/[id].
 */
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiInternalError, apiSuccess } from '@/lib/api/standardResponse';
import { readWaiting } from '@/services/planner/waiting';
import { logger } from '@/utils/logger';

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    return apiSuccess({ items: await readWaiting(request.supabase, request.user.id) });
  } catch (error) {
    logger.error('waiting list could not be read', error, 'CatWaitingAPI');
    return apiInternalError('What waits for you could not be read');
  }
});
