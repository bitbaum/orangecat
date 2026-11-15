/**
 * POST /api/messages/attachments/[id]/transcript — the words of a voice
 * message, for someone in its conversation.
 *
 * Made once and kept on the file's row: the first person to tap "Show text"
 * pays for it (their own Groq or OpenAI key, else their free allowance), and
 * everybody after reads the kept words. POST, not GET: it may call a model.
 */

import { isActiveParticipant } from '@/features/messaging/server/attachments';
import {
  mediaOfMessages,
  transcribeAttachment,
} from '@/features/messaging/server/attachment-media';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiError,
  apiNotFound,
  apiRateLimited,
  apiSuccess,
  handleApiError,
} from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { createAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';
import { DATABASE_TABLES } from '@/config/database-tables';
import { rateLimitAction, retryAfterSeconds } from '@/lib/rate-limit';
import { logger } from '@/utils/logger';

export const POST = withAuth(
  async (req: AuthenticatedRequest, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const invalid = getValidationError(validateUUID(id, 'attachment ID'));
    if (invalid) {
      return invalid;
    }
    try {
      const limited = await rateLimitAction('VOICE_TRANSCRIPT', req.user.id);
      if (!limited.success) {
        return apiRateLimited(
          'Too many at once. Try again in a moment.',
          retryAfterSeconds(limited)
        );
      }
      const admin = createAdminClient();
      const { data } = await fromTable(admin, DATABASE_TABLES.MESSAGE_ATTACHMENTS)
        .select('message_id, conversation_id, kind')
        .eq('id', id)
        .is('removed_at', null)
        .maybeSingle();
      const file = data as {
        message_id: string | null;
        conversation_id: string;
        kind: string;
      } | null;
      // Not found, not on a message yet, or not the reader's conversation: one answer.
      if (
        !file?.message_id ||
        file.kind !== 'audio' ||
        !(await isActiveParticipant(admin, file.conversation_id, req.user.id))
      ) {
        return apiNotFound('Voice message not found');
      }
      const row = (
        (await mediaOfMessages(admin, [file.message_id])).get(file.message_id) ?? []
      ).find(r => r.id === id);
      if (!row) {
        return apiNotFound('Voice message not found');
      }
      const heard = await transcribeAttachment(admin, row, req.user.id);
      if (heard.ok) {
        return apiSuccess({ text: heard.text });
      }
      switch (heard.reason) {
        case 'limit':
          return apiError(
            'You have used today’s free AI allowance. Add your own Groq or OpenAI key in Settings → AI to read voice messages without a limit.',
            'RATE_LIMITED',
            429
          );
        case 'too_long':
          return apiBadRequest('This voice message is too long to turn into text.');
        case 'unavailable':
          return apiError(
            'Voice messages cannot be turned into text right now.',
            'TRANSCRIBE_UNAVAILABLE',
            503
          );
        default:
          return apiError(
            'Could not turn this voice message into text. Try again.',
            'TRANSCRIBE_FAILED',
            502
          );
      }
    } catch (error) {
      logger.error('Voice transcript failed', { error, attachmentId: id }, 'Messages');
      return handleApiError(error);
    }
  }
);
