/**
 * POST /api/groups/[slug]/transfer-founder — hand founder ownership to another member.
 */

import { z } from 'zod';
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
import { apiErrorMessage } from '@/lib/api/errorMessage';
import { callRpc } from '@/lib/supabase/untyped';
import { resolveGroupBySlug } from '@/domain/groups/helpers.server';
import { logger } from '@/utils/logger';

const transferSchema = z.object({
  new_founder_id: z.string().guid(),
});

export const POST = withAuth(
  async (req: AuthenticatedRequest, { params }: { params: Promise<{ slug: string }> }) => {
    const { slug } = await params;
    try {
      const { user, supabase } = req;

      const rl = await rateLimitWriteAsync(user.id);
      if (!rl.success) {
        return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
      }

      const parsed = transferSchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) {
        return apiValidationError('Choose a valid member to transfer ownership to.');
      }

      const group = await resolveGroupBySlug(supabase, slug);
      if (!group) {
        return apiNotFound('Group not found');
      }

      const { data, error } = await callRpc(supabase, 'transfer_group_founder', {
        p_group_id: group.id,
        p_new_founder_id: parsed.data.new_founder_id,
      });

      if (error) {
        logger.error('Founder transfer RPC failed', { error, groupId: group.id }, 'Groups');
        return handleApiError(error);
      }

      const res = (data ?? {}) as { success?: boolean; code?: string; error?: string };
      if (!res.success) {
        if (res.code === 'forbidden') {
          return apiForbidden(apiErrorMessage(res, 'Only the founder can transfer ownership'));
        }
        if (res.code === 'not_found') {
          return apiNotFound(apiErrorMessage(res, 'Member not found'));
        }
        return apiValidationError(apiErrorMessage(res, 'Could not transfer founder ownership'));
      }

      return apiSuccess({ message: 'Founder ownership transferred' });
    } catch (error) {
      logger.error('Founder transfer error', { error }, 'Groups');
      return handleApiError(error);
    }
  }
);
