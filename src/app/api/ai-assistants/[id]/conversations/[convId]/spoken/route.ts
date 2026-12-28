/**
 * POST /api/ai-assistants/[id]/conversations/[convId]/spoken  { role, content }
 *
 * One finished line of a live call, kept in the conversation it was held in
 * (services/voice/spoken-lines.ts). The provider heard and answered; this is
 * how the chat comes to hold what was said. No model is asked and nothing is
 * charged.
 */
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiInternalError,
  apiNotFound,
  apiRateLimited,
  apiSuccess,
} from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { applyRateLimitHeaders, rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { AI_MESSAGE_MAX_CHARS } from '@/lib/validation/ai';
import { verifyConversation } from '@/services/ai/sendMessage-internals';
import { storeSpokenLine } from '@/services/voice/spoken-lines';
import { logger } from '@/utils/logger';

interface RouteContext {
  params: Promise<{ id: string; convId: string }>;
}

const Body = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(AI_MESSAGE_MAX_CHARS),
});

export const POST = withAuth(async (request: AuthenticatedRequest, context: RouteContext) => {
  const { id, convId } = await context.params;
  const invalid =
    getValidationError(validateUUID(id, 'assistant ID')) ??
    getValidationError(validateUUID(convId, 'conversation ID'));
  if (invalid) {
    return invalid;
  }
  try {
    const limit = await rateLimitWriteAsync(request.user.id);
    if (!limit.success) {
      return applyRateLimitHeaders(
        apiRateLimited('Rate limit exceeded', retryAfterSeconds(limit)),
        limit
      );
    }
    const parsed = Body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return apiBadRequest('Expected { role, content }.');
    }
    // The person's own conversation with this bot, and an open one.
    const mine = await verifyConversation(request.supabase, convId, id, request.user.id);
    if ('error' in mine) {
      return mine.error.code === 'ARCHIVED'
        ? apiBadRequest('Conversation is archived')
        : apiNotFound('Conversation not found');
    }
    const stored = await storeSpokenLine(
      request.supabase,
      convId,
      parsed.data.role,
      parsed.data.content
    );
    if (!stored) {
      return apiInternalError('The line could not be kept.');
    }
    return applyRateLimitHeaders(apiSuccess(stored), limit);
  } catch (error) {
    logger.error('spoken line route failed', error, 'LiveCall');
    return apiInternalError();
  }
});
