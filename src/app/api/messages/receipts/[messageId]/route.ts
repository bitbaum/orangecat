/**
 * GET /api/messages/receipts/[messageId] — "Message info" for the caller's
 * own message: each other person, when it reached their device and when they
 * read it. Anyone but the sender gets the same 404 as a message that does not
 * exist.
 */
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import { apiNotFound, apiSuccess, handleApiError } from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { logger } from '@/utils/logger';
import { receiptsFor } from '@/features/messaging/server/receipts';

export const GET = withAuth(
  async (req: AuthenticatedRequest, { params }: { params: Promise<{ messageId: string }> }) => {
    const { messageId } = await params;
    const invalid = getValidationError(validateUUID(messageId, 'message ID'));
    if (invalid) {
      return invalid;
    }
    try {
      const receipts = await receiptsFor(createAdminClient(), req.user.id, messageId);
      return receipts ? apiSuccess({ receipts }) : apiNotFound('Message not found');
    } catch (error) {
      logger.error('Could not read receipts', { error, messageId }, 'Messages');
      return handleApiError(error);
    }
  }
);
