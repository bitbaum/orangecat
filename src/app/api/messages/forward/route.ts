/**
 * POST /api/messages/forward — send a copy of a message, marked forwarded,
 * to up to five of the caller's conversations (server/forward.ts).
 */
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  apiCreated,
  apiForbidden,
  apiNotFound,
  apiValidationError,
  apiRateLimited,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitAction, retryAfterSeconds } from '@/lib/rate-limit';
import { logger } from '@/utils/logger';
import { ATTACHMENT_PREVIEW_LABELS } from '@/features/messaging/api-helpers.server';
import { FORWARD_MAX, forwardMessage } from '@/features/messaging/server/forward';

const schema = z.object({
  messageId: z.string().guid(),
  conversationIds: z.array(z.string().guid()).min(1).max(FORWARD_MAX),
});

export const POST = withAuth(async (req: AuthenticatedRequest) => {
  try {
    // A forward is a message per conversation: it spends the sending budget.
    const limited = await rateLimitAction('MESSAGE_SEND', req.user.id);
    if (!limited.success) {
      return apiRateLimited('Rate limit exceeded. Please slow down.', retryAfterSeconds(limited));
    }
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return apiValidationError('Expected messageId and conversationIds');
    }
    const result = await forwardMessage(
      createAdminClient(),
      req.user.id,
      parsed.data.messageId,
      parsed.data.conversationIds,
      ATTACHMENT_PREVIEW_LABELS
    );
    if (!result.ok) {
      return result.code === 'forbidden'
        ? apiForbidden('Not a participant in one of those conversations')
        : apiNotFound('Message not found');
    }
    return apiCreated({ ids: result.ids });
  } catch (error) {
    logger.error('Forward failed', { error }, 'Messages');
    return handleApiError(error);
  }
});
