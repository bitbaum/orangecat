/**
 * POST /api/messages/hide — "Delete for me": the message leaves the caller's
 * view and stays for everyone else.
 */
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  apiNotFound,
  apiRateLimited,
  apiSuccess,
  apiValidationError,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { logger } from '@/utils/logger';
import { hideMessage } from '@/features/messaging/server/receipts';

const schema = z.object({ messageId: z.string().guid() });

export const POST = withAuth(async (req: AuthenticatedRequest) => {
  try {
    const rl = await rateLimitWriteAsync(req.user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return apiValidationError('Expected messageId');
    }
    const hidden = await hideMessage(createAdminClient(), req.user.id, parsed.data.messageId);
    return hidden ? apiSuccess({ hidden: true }) : apiNotFound('Message not found');
  } catch (error) {
    logger.error('Could not hide a message', { error }, 'Messages');
    return handleApiError(error);
  }
});
