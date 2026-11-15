/**
 * PATCH /api/messages/[conversationId]/settings — the caller's own pin and
 * mute for a conversation. Nobody else in it can see either.
 */
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  apiForbidden,
  apiRateLimited,
  apiSuccess,
  apiValidationError,
  handleApiError,
} from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { logger } from '@/utils/logger';
import { DATABASE_TABLES } from '@/config/database-tables';
import { fromTable } from '@/lib/supabase/untyped';

const schema = z
  .object({ pinned: z.boolean().optional(), muted: z.boolean().optional() })
  .refine(body => body.pinned !== undefined || body.muted !== undefined, {
    message: 'Nothing to change',
  });

export const PATCH = withAuth(
  async (
    req: AuthenticatedRequest,
    { params }: { params: Promise<{ conversationId: string }> }
  ) => {
    const { conversationId } = await params;
    const invalid = getValidationError(validateUUID(conversationId, 'conversation ID'));
    if (invalid) {
      return invalid;
    }
    try {
      const rl = await rateLimitWriteAsync(req.user.id);
      if (!rl.success) {
        return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
      }
      const parsed = schema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) {
        return apiValidationError('Expected pinned or muted');
      }
      const update: Record<string, unknown> = {};
      if (parsed.data.pinned !== undefined) {
        update.pinned_at = parsed.data.pinned ? new Date().toISOString() : null;
      }
      if (parsed.data.muted !== undefined) {
        update.muted = parsed.data.muted;
      }
      const { data, error } = await fromTable(
        createAdminClient(),
        DATABASE_TABLES.CONVERSATION_PARTICIPANTS
      )
        .update(update)
        .eq('conversation_id', conversationId)
        .eq('user_id', req.user.id)
        .eq('is_active', true)
        .select('user_id');
      if (error) {
        throw new Error(error.message);
      }
      if (!data || data.length === 0) {
        return apiForbidden('Not a participant in this conversation');
      }
      return apiSuccess({ ...parsed.data });
    } catch (error) {
      logger.error('Could not save conversation settings', { error, conversationId }, 'Messages');
      return handleApiError(error);
    }
  }
);
