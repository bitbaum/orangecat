/**
 * POST /api/groups/join/[token] — redeem a shareable group invite link.
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiSuccess,
  apiForbidden,
  apiNotFound,
  apiValidationError,
  apiRateLimited,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { acceptGroupInviteLink } from '@/domain/groups/invite-links.server';
import { logger } from '@/utils/logger';

export const POST = withAuth(
  async (req: AuthenticatedRequest, { params }: { params: Promise<{ token: string }> }) => {
    const { token } = await params;
    try {
      const { user } = req;

      const rl = await rateLimitWriteAsync(user.id);
      if (!rl.success) {
        return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
      }

      const admin = getAdminClient() as unknown as AnySupabaseClient;
      const result = await acceptGroupInviteLink(admin, token, user.id);

      if (!result.ok) {
        if ('dbError' in result) {
          return handleApiError(result.dbError);
        }
        if (result.code === 'not_found') {
          return apiNotFound(result.message);
        }
        if (result.code === 'forbidden') {
          return apiForbidden(result.message);
        }
        return apiValidationError(result.message);
      }

      return apiSuccess({
        message: result.message,
        group_slug: result.group_slug,
      });
    } catch (error) {
      logger.error('Group invite link accept error', { error }, 'Groups');
      return handleApiError(error);
    }
  }
);
