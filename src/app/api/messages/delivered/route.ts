/**
 * POST /api/messages/delivered — the caller's device has received these
 * conversations up to now: the senders' second tick. One request for many
 * conversations, because the Messenger reports every conversation the list
 * loads with something new in it. Logs the moment for "Message info" when
 * there was something new to receive (server/receipts.ts). A conversation the
 * caller is not in is skipped, never an error.
 */
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  apiRateLimited,
  apiSuccess,
  apiValidationError,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { logger } from '@/utils/logger';
import { recordMark } from '@/features/messaging/server/receipts';

const schema = z.object({ conversationIds: z.array(z.string().guid()).min(1).max(100) });

export const POST = withAuth(async (req: AuthenticatedRequest) => {
  try {
    const rl = await rateLimitWriteAsync(req.user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return apiValidationError('Expected conversationIds');
    }
    const admin = createAdminClient();
    let marked = 0;
    for (const id of new Set(parsed.data.conversationIds)) {
      if (await recordMark(admin, id, req.user.id, 'delivered')) {
        marked += 1;
      }
    }
    return apiSuccess({ marked });
  } catch (error) {
    logger.error('Error marking conversations delivered', { error }, 'Messages');
    return handleApiError(error);
  }
});
