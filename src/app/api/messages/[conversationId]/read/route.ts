/**
 * POST /api/messages/[conversationId]/read — the caller has read the
 * conversation up to now. Moves their read mark (and, since reading is
 * receiving, their delivered mark), and logs the moment for "Message info"
 * when there was something new to read (server/receipts.ts).
 */
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  apiSuccess,
  apiForbidden,
  apiRateLimited,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { logger } from '@/utils/logger';
import { validateUUID, getValidationError } from '@/lib/api/validation';
import { recordMark } from '@/features/messaging/server/receipts';

export const POST = withAuth(
  async (
    req: AuthenticatedRequest,
    { params }: { params: Promise<{ conversationId: string }> }
  ) => {
    const { conversationId } = await params;
    const idValidation = getValidationError(validateUUID(conversationId, 'conversation ID'));
    if (idValidation) {
      return idValidation;
    }
    try {
      const rl = await rateLimitWriteAsync(req.user.id);
      if (!rl.success) {
        return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
      }
      if (!(await recordMark(createAdminClient(), conversationId, req.user.id, 'read'))) {
        return apiForbidden('Not a participant in this conversation');
      }
      return apiSuccess({ success: true });
    } catch (error) {
      logger.error('Error marking conversation as read', { error, conversationId }, 'Messages');
      return handleApiError(error);
    }
  }
);
