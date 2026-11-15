/**
 * GET /api/messages/edits/[messageId] — what a message said before each edit,
 * oldest first, for someone in its conversation.
 */
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import { apiNotFound, apiSuccess, handleApiError } from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { logger } from '@/utils/logger';
import { editsOf } from '@/features/messaging/server/receipts';

export const GET = withAuth(
  async (req: AuthenticatedRequest, { params }: { params: Promise<{ messageId: string }> }) => {
    const { messageId } = await params;
    const invalid = getValidationError(validateUUID(messageId, 'message ID'));
    if (invalid) {
      return invalid;
    }
    try {
      const edits = await editsOf(createAdminClient(), req.user.id, messageId);
      return edits ? apiSuccess({ edits }) : apiNotFound('Message not found');
    } catch (error) {
      logger.error('Could not read edits', { error, messageId }, 'Messages');
      return handleApiError(error);
    }
  }
);
